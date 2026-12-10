import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  contactOf,
  createTask,
  demoUser,
  registeredUser,
  TestUser,
  uniqueEmail,
} from './helpers';

/** Incompressible base64, so Postgres cannot shrink it below the size checks. */
function randomBase64(length: number): string {
  const bytes = new Uint8Array(Math.ceil((length * 3) / 4));
  for (let i = 0; i < bytes.length; i += 65_536) {
    crypto.getRandomValues(bytes.subarray(i, i + 65_536));
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).slice(0, length);
}

const task = { title: 'Limits', status: 'todo', priority: 'medium', category: 'User Story' };

// Values a client can write without the app's forms (security review of feature 3).
describe('data limits', () => {
  let member: TestUser;
  let visitor: TestUser;

  beforeAll(async () => {
    member = await registeredUser('Limits');
    visitor = await demoUser();
  });

  it.each([
    ['an oversized title', { title: 'x'.repeat(201) }],
    ['a blank title', { title: '   ' }],
    ['an unknown status', { status: 'anything<script>' }],
    ['an unknown priority', { priority: 'critical' }],
    ['an unknown category', { category: 'Epic' }],
    ['subtasks that are not an array', { subtasks: {} }],
    ['a subtask without done', { subtasks: [{ id: 's', title: 'x' }] }],
    ['a subtask nested in an extra array', { subtasks: [[{ id: 's', title: 'x', done: true }]] }],
    [
      'a subtask with an oversized title',
      { subtasks: [{ id: 's', title: 'x'.repeat(201), done: false }] },
    ],
    [
      'a file that links to another site',
      { files: [{ name: 'Invoice.pdf', data: 'https://attacker.example/x' }] },
    ],
    [
      'a file that is not an image',
      { files: [{ name: 'a.html', data: 'data:text/html;base64,PGI+' }] },
    ],
  ])('refuses %s', async (_case, values) => {
    const { error } = await member.client.rpc('create_task_with_contacts', {
      task_data: { ...task, ...values },
      contact_ids: [],
    });
    expect(error).not.toBeNull();
  });

  it('accepts an image file and valid subtasks', async () => {
    const { error } = await member.client.rpc('create_task_with_contacts', {
      task_data: {
        ...task,
        subtasks: [{ id: 's1', title: 'Check', done: true }],
        files: [
          {
            id: 'f1',
            name: 'a.png',
            type: 'image/png',
            size: 3,
            createdAt: '2026-12-10',
            data: 'data:image/png;base64,AAAA',
          },
        ],
      },
      contact_ids: [],
    });
    expect(error).toBeNull();
  });

  it('refuses malformed contact values', async () => {
    const base = { first_name: 'Val', last_name: 'Id', color: '#FF7A00', initials: 'VI' };
    for (const values of [
      { email: 'not-an-email' },
      { email: uniqueEmail('p'), phone: '1'.repeat(31) },
      { email: uniqueEmail('c'), color: 'red' },
      { email: uniqueEmail('i'), initials: 'ABC' },
    ]) {
      const { error } = await member.client.from('contacts').insert({ ...base, ...values });
      expect(error?.code).toBe('23514');
    }
  });

  it('caps a demo board at 50 tasks', async () => {
    const quota = await demoUser();
    const { count } = await quota.client.from('tasks').select('id', { count: 'exact', head: true });
    for (let i = count ?? 0; i < 50; i++) await createTask(quota.client, `Task ${i}`);
    const { error } = await quota.client.rpc('create_task_with_contacts', {
      task_data: task,
      contact_ids: [],
    });
    expect(error?.message).toContain('The demo board is full');
  });

  it('caps the files of a demo board at 20 MB', async () => {
    const quota = await demoUser();
    const files = [
      { id: 'f', name: 'big.png', data: `data:image/png;base64,${randomBase64(2_900_000)}` },
    ];
    let refused: string | undefined;
    for (let i = 0; i < 8 && !refused; i++) {
      const { error } = await quota.client.rpc('create_task_with_contacts', {
        task_data: { ...task, files },
        contact_ids: [],
      });
      refused = error?.message;
    }
    expect(refused).toContain('20 MB of files');
  });

  it('refuses to turn a demo user into a permanent account before feature 9', async () => {
    const { error } = await visitor.client.auth.updateUser({ email: uniqueEmail('convert') });
    expect(error).not.toBeNull();
    const { data } = await adminClient().auth.admin.getUserById(visitor.id);
    expect(data.user?.is_anonymous).toBe(true);
  });

  it('still lets a demo user refresh its session (the block fires only on the conversion)', async () => {
    const { data, error } = await visitor.client.auth.refreshSession();
    expect(error).toBeNull();
    expect(data.user?.is_anonymous).toBe(true);
  });
});

describe('isolation by id', () => {
  let member: TestUser;
  let visitor: TestUser;
  let otherVisitor: TestUser;

  beforeAll(async () => {
    member = await registeredUser('Isolation');
    visitor = await demoUser();
    otherVisitor = await demoUser();
  });

  it("a demo user cannot change or delete another visitor's task", async () => {
    const theirs = await createTask(otherVisitor.client, 'Not yours');
    await visitor.client.from('tasks').update({ title: 'Changed' }).eq('id', theirs.id);
    await visitor.client.from('tasks').delete().eq('id', theirs.id);
    const { data } = await adminClient().from('tasks').select('title').eq('id', theirs.id).single();
    expect(data?.title).toBe('Not yours');
  });

  it('a demo user cannot update a registered task through the RPC', async () => {
    const real = await createTask(member.client, 'Real');
    const { error } = await visitor.client.rpc('update_task_with_contacts', {
      p_task_id: real.id,
      task_data: { title: 'Changed' },
      contact_ids: [],
    });
    expect(error?.code).toBe('P0002');
    const { data } = await adminClient().from('tasks').select('title').eq('id', real.id).single();
    expect(data?.title).toBe('Real');
  });

  it('a demo user cannot remove assignments of a registered task', async () => {
    const contact = await contactOf(member.id);
    const real = await createTask(member.client, 'Assigned', [contact!.id]);
    await visitor.client.from('task_contacts').delete().eq('task_id', real.id);
    const { data } = await adminClient()
      .from('task_contacts')
      .select('contact_id')
      .eq('task_id', real.id);
    expect(data).toHaveLength(1);
  });

  it('a registered user cannot change or delete a demo task by id', async () => {
    const demo = await createTask(visitor.client, 'Demo only');
    await member.client.from('tasks').update({ title: 'Changed' }).eq('id', demo.id);
    await member.client.from('tasks').delete().eq('id', demo.id);
    const { data } = await adminClient().from('tasks').select('title').eq('id', demo.id).single();
    expect(data?.title).toBe('Demo only');
  });

  it('deleting an account deletes its contact and keeps the shared tasks', async () => {
    const leaver = await registeredUser('Erased');
    const own = await contactOf(leaver.id);
    const shared = await createTask(member.client, 'Assigned to the leaver', [own!.id]);
    await adminClient().auth.admin.deleteUser(leaver.id);

    const { data: contact } = await adminClient().from('contacts').select('id').eq('id', own!.id);
    const { data: task } = await adminClient().from('tasks').select('id').eq('id', shared.id);
    expect(contact).toEqual([]);
    expect(task).toHaveLength(1);
  });
});
