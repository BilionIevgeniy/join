import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  contactOf,
  createTask,
  demoUser,
  ownWorkspaceOf,
  registeredUser,
  shareWorkspace,
  taskRow,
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
    ['a title padded with spaces', { title: `${' '.repeat(100_000)}x` }],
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
      'a subtask with an oversized id',
      { subtasks: [{ id: 'x'.repeat(100_000), title: 'x', done: false }] },
    ],
    [
      'a subtask with an oversized extra key',
      { subtasks: [{ id: 's', title: 'x', done: false, note: 'x'.repeat(100_000) }] },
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
      p_workspace_id: await ownWorkspaceOf(member.id),
      task_data: { ...task, ...values },
      contact_ids: [],
    });
    expect(error).not.toBeNull();
  });

  it('accepts an image file and valid subtasks', async () => {
    const { error } = await member.client.rpc('create_task_with_contacts', {
      p_workspace_id: await ownWorkspaceOf(member.id),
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
    const base = {
      workspace_id: await ownWorkspaceOf(member.id),
      first_name: 'Val',
      last_name: 'Id',
      color: '#FF7A00',
      initials: 'VI',
    };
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

  it('accepts 50 subtasks with the longest title the form allows', async () => {
    const subtasks = Array.from({ length: 50 }, () => ({
      id: crypto.randomUUID(),
      title: 'ß'.repeat(200),
      done: false,
    }));
    const { error } = await member.client.rpc('create_task_with_contacts', {
      p_workspace_id: await ownWorkspaceOf(member.id),
      task_data: { ...task, subtasks },
      contact_ids: [],
    });
    expect(error).toBeNull();
  });

  it('refuses oversized subtasks from a demo user who changes a task directly', async () => {
    const own = await createTask(visitor.client, 'Grows');
    const { error } = await visitor.client
      .from('tasks')
      .update({ subtasks: [{ id: 'x'.repeat(100_000), title: 'x', done: false }] })
      .eq('id', own.id);
    expect(error?.code).toBe('23514');
  });

  it('refuses names padded with spaces', async () => {
    const base = {
      workspace_id: await ownWorkspaceOf(member.id),
      color: '#FF7A00',
      initials: 'VI',
    };
    for (const names of [
      { first_name: `${' '.repeat(100_000)}x`, last_name: 'Id' },
      { first_name: 'Val', last_name: ' '.repeat(100_000) },
    ]) {
      const { error } = await member.client
        .from('contacts')
        .insert({ ...base, ...names, email: uniqueEmail('pad') });
      expect(error?.code).toBe('23514');
    }
  });

  it('caps the metadata of an account, also when it grows in small steps', async () => {
    const growing = await demoUser();
    let refused = false;
    for (let i = 0; i < 5 && !refused; i++) {
      const { error } = await growing.client.auth.updateUser({
        data: { [`key${i}`]: 'x'.repeat(3000) },
      });
      refused = error !== null;
    }
    expect(refused).toBe(true);
    const { data } = await adminClient().auth.admin.getUserById(growing.id);
    expect(JSON.stringify(data.user?.user_metadata).length).toBeLessThan(8192);
  });

  it('refuses a long full_name, which Auth would copy into every audit row', async () => {
    const { error } = await visitor.client.auth.updateUser({
      data: { full_name: 'x'.repeat(101) },
    });
    expect(error).not.toBeNull();
  });

  it('holds the demo quota against parallel requests', async () => {
    const quota = await demoUser();
    await Promise.allSettled(
      Array.from({ length: 80 }, (_, i) => createTask(quota.client, `Parallel ${i}`)),
    );
    const { count } = await quota.client.from('tasks').select('id', { count: 'exact', head: true });
    expect(count).toBe(50);
  });

  it('caps a demo board at 50 tasks', async () => {
    const quota = await demoUser();
    const { count } = await quota.client.from('tasks').select('id', { count: 'exact', head: true });
    for (let i = count ?? 0; i < 50; i++) await createTask(quota.client, `Task ${i}`);
    const { error } = await quota.client.rpc('create_task_with_contacts', {
      p_workspace_id: await ownWorkspaceOf(quota.id),
      task_data: task,
      contact_ids: [],
    });
    expect(error?.message).toContain('The demo board is full');
  });

  it('does not tell a stranger that a demo board is full', async () => {
    const quota = await demoUser();
    const board = await ownWorkspaceOf(quota.id);
    for (let i = 0; i < 46; i++) await createTask(quota.client, `Task ${i}`);
    const { error } = await member.client
      .from('tasks')
      .insert(taskRow({ workspace_id: board, title: 'Probe', category: 'User Story' }));
    expect(error?.code).toBe('42501');
  });

  it('caps the files of a demo board at 3 MB', async () => {
    const quota = await demoUser();
    const files = [
      { id: 'f', name: 'big.png', data: `data:image/png;base64,${randomBase64(2_900_000)}` },
    ];
    let refused: string | undefined;
    for (let i = 0; i < 8 && !refused; i++) {
      const { error } = await quota.client.rpc('create_task_with_contacts', {
        p_workspace_id: await ownWorkspaceOf(quota.id),
        task_data: { ...task, files },
        contact_ids: [],
      });
      refused = error?.message;
    }
    expect(refused).toContain('3 MB of files');
  });

  it('counts the real size of demo files, not the compressed one', async () => {
    const quota = await demoUser();
    const files = [
      { id: 'f', name: 'flat.png', data: `data:image/png;base64,${'A'.repeat(1_600_000)}` },
    ];
    const taskData = {
      p_workspace_id: await ownWorkspaceOf(quota.id),
      task_data: { ...task, files },
      contact_ids: [],
    };
    const first = await quota.client.rpc('create_task_with_contacts', taskData);
    const second = await quota.client.rpc('create_task_with_contacts', taskData);
    expect(first.error).toBeNull();
    expect(second.error?.message).toContain('3 MB of files');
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

  // With the right version, so that only the isolation can refuse it. The answer is "not found", as
  // a conflict would tell that the task exists.
  it('a demo user cannot update a foreign task through the RPC', async () => {
    const foreign = [
      await createTask(member.client, 'Foreign'),
      await createTask(otherVisitor.client, 'Foreign'),
    ];
    for (const { id } of foreign) {
      const { error } = await visitor.client.rpc('update_task_with_contacts', {
        p_task_id: id,
        task_data: { title: 'Changed' },
        contact_ids: [],
        expected_version: 1,
      });
      expect(error?.code).toBe('P0002');
      const { data } = await adminClient().from('tasks').select('title').eq('id', id).single();
      expect(data?.title).toBe('Foreign');
    }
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

  it('a demo user cannot change or delete a registered contact by id', async () => {
    // Without an account, so only the demo isolation can refuse it.
    const { data: plain } = await member.client
      .from('contacts')
      .insert({
        workspace_id: await ownWorkspaceOf(member.id),
        first_name: 'Plain',
        last_name: 'Contact',
        email: uniqueEmail('plain'),
        color: '#FF7A00',
        initials: 'PC',
      })
      .select()
      .single();
    await visitor.client.from('contacts').update({ first_name: 'Changed' }).eq('id', plain!.id);
    await visitor.client.from('contacts').delete().eq('id', plain!.id);
    const { data } = await adminClient()
      .from('contacts')
      .select('first_name')
      .eq('id', plain!.id)
      .single();
    expect(data?.first_name).toBe('Plain');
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
    const workspaceId = await shareWorkspace(member, leaver);
    const own = await contactOf(leaver.id, workspaceId);
    const shared = await createTask(member.client, 'Assigned to the leaver', [own!.id]);
    await adminClient().auth.admin.deleteUser(leaver.id);

    const { data: contact } = await adminClient().from('contacts').select('id').eq('id', own!.id);
    const { data: task } = await adminClient().from('tasks').select('id').eq('id', shared.id);
    expect(contact).toEqual([]);
    expect(task).toHaveLength(1);
  });
});
