import { beforeAll, describe, expect, it } from 'vitest';
import {
  generateAvatarColor,
  generateInitials,
} from '../../src/app/features/contacts/domain/contact-avatar';
import {
  adminClient,
  contactOf,
  createTask,
  ownWorkspaceOf,
  registeredUser,
  shareWorkspace,
  signUpRaw,
  taskRow,
  TestUser,
  uniqueEmail,
} from './helpers';

describe('registered users', () => {
  let anna: TestUser;
  /** A member of Anna's workspace. */
  let ben: TestUser;
  let stranger: TestUser;
  let shared: string;

  beforeAll(async () => {
    anna = await registeredUser('Anna', 'Arendt');
    ben = await registeredUser('Ben', 'Brecht');
    stranger = await registeredUser('Stranger');
    shared = await shareWorkspace(anna, ben);
  });

  describe('sign-up trigger', () => {
    it('creates the contact from the sign-up names, with initials and color', async () => {
      const contact = await contactOf(anna.id);
      expect(contact).toMatchObject({
        first_name: 'Anna',
        last_name: 'Arendt',
        email: anna.email,
        initials: 'AA',
        color: generateAvatarColor('Anna'),
        workspace_id: await ownWorkspaceOf(anna.id),
      });
    });

    it('creates a workspace of their own, with the user as its owner', async () => {
      const { data } = await stranger.client
        .from('workspaces')
        .select('name, demo_user_id, workspace_members(user_id, role)');
      expect(data).toEqual([
        {
          name: "Stranger's workspace",
          demo_user_id: null,
          workspace_members: [{ user_id: stranger.id, role: 'owner' }],
        },
      ]);
    });

    it('makes the same initials as the app, also when one letter has two capitals', async () => {
      const user = await registeredUser('Eve', 'ßmith');
      expect((await contactOf(user.id))?.initials).toBe(generateInitials('Eve', 'ßmith'));
    });

    it('uses the same avatar palette as the app', async () => {
      for (const name of ['Zoe', 'Ölaf', 'mia', 'Xaver']) {
        const user = await registeredUser(name, 'Tester', uniqueEmail('palette'));
        expect((await contactOf(user.id))?.color).toBe(generateAvatarColor(name));
      }
    });

    it('gives a sign-up with an existing contact email its own row, without taking the old one over', async () => {
      const email = uniqueEmail('taken');
      const { data: existing } = await anna.client
        .from('contacts')
        .insert({
          workspace_id: await ownWorkspaceOf(anna.id),
          first_name: 'Carla',
          last_name: 'Cole',
          email,
          color: '#FF7A00',
          initials: 'CC',
        })
        .select()
        .single();

      const carla = await registeredUser('Carla', 'Cole', email);

      const own = await contactOf(carla.id);
      expect(own?.id).not.toBe(existing!.id);
      const { data: old } = await adminClient()
        .from('contacts')
        .select('auth_user_id')
        .eq('id', existing!.id)
        .single();
      expect(old?.auth_user_id).toBeNull();
    });

    it.each([
      ['no first name', uniqueEmail('noname'), {}, 'The name is not valid'],
      ['markup in a name', uniqueEmail('markup'), { first_name: '<b>' }, 'The name is not valid'],
      [
        'an oversized name',
        uniqueEmail('long'),
        { first_name: 'x'.repeat(51) },
        'The name is not valid',
      ],
      [
        'an email the contacts refuse',
        'eve@localhost',
        { first_name: 'Eve' },
        'The email address is not valid',
      ],
    ])(
      'refuses a sign-up with %s and names no table or row',
      async (_case, email, data, message) => {
        const response = await signUpRaw(email, data);
        expect(response.ok).toBe(false);
        expect(await response.json()).toEqual({ code: 'P0001', message });
      },
    );
  });

  describe('shared workspace', () => {
    it('shows a member the tasks another member created, and a stranger nothing', async () => {
      const task = await createTask(anna.client, 'Shared task');
      const seen = await ben.client.from('tasks').select('id').eq('id', task.id);
      expect(seen.data).toHaveLength(1);
      const hidden = await stranger.client.from('tasks').select('id').eq('id', task.id);
      expect(hidden).toMatchObject({ error: null, data: [] });
    });

    it('keeps its tasks when a member who worked on them deletes the account', async () => {
      const leaver = await registeredUser('Leaver');
      await shareWorkspace(anna, leaver);
      const { data: task } = await leaver.client
        .from('tasks')
        .insert(
          taskRow({ workspace_id: shared, title: 'Outlives its creator', category: 'User Story' }),
        )
        .select('id')
        .single();
      await adminClient().auth.admin.deleteUser(leaver.id);

      const { data } = await ben.client.from('tasks').select('id').eq('id', task!.id);
      expect(data).toHaveLength(1);
    });
  });

  describe('protected columns', () => {
    it('cannot link a new contact to an account', async () => {
      const { error } = await anna.client.from('contacts').insert({
        workspace_id: await ownWorkspaceOf(anna.id),
        first_name: 'Eve',
        last_name: 'X',
        color: '#000000',
        initials: 'EX',
        email: uniqueEmail('eve'),
        auth_user_id: ben.id,
      });
      expect(error?.code).toBe('42501');
    });

    it('cannot unlink a contact, or move a contact or task to another workspace', async () => {
      const own = await contactOf(anna.id);
      const elsewhere = { workspace_id: await ownWorkspaceOf(ben.id) };
      for (const patch of [{ auth_user_id: null }, elsewhere]) {
        const { error } = await anna.client.from('contacts').update(patch).eq('id', own!.id);
        expect(error?.code).toBe('42501');
      }
      const task = await createTask(anna.client, 'Stays here');
      const moved = await anna.client.from('tasks').update(elsewhere).eq('id', task.id);
      expect(moved.error?.code).toBe('42501');
    });
  });

  describe('contacts of other accounts', () => {
    it("cannot edit another account's contact", async () => {
      const bens = await contactOf(ben.id, shared);
      const { data } = await anna.client
        .from('contacts')
        .update({ first_name: 'Hacked' })
        .eq('id', bens!.id)
        .select();
      expect(data).toEqual([]);
      expect((await contactOf(ben.id, shared))?.first_name).toBe('Ben');
    });

    it('can edit its own contact', async () => {
      const own = await contactOf(anna.id);
      const { data } = await anna.client
        .from('contacts')
        .update({ phone: '+49 30 123' })
        .eq('id', own!.id)
        .select();
      expect(data).toHaveLength(1);
    });

    it('cannot delete a contact that has an account, its own included', async () => {
      for (const user of [ben, anna]) {
        const contact = await contactOf(user.id, shared);
        await anna.client.from('contacts').delete().eq('id', contact!.id);
        expect(await contactOf(user.id, shared)).not.toBeNull();
      }
    });

    it('can delete a contact without an account', async () => {
      const { data: plain } = await anna.client
        .from('contacts')
        .insert({
          workspace_id: await ownWorkspaceOf(anna.id),
          first_name: 'Dora',
          last_name: 'D',
          email: uniqueEmail('dora'),
          color: '#FF7A00',
          initials: 'DD',
        })
        .select()
        .single();
      const { data } = await ben.client.from('contacts').delete().eq('id', plain!.id).select();
      expect(data).toHaveLength(1);
    });

    it('refuses names that are too long or carry markup', async () => {
      for (const first_name of ['x'.repeat(51), '<script>', '   ']) {
        const { error } = await anna.client.from('contacts').insert({
          workspace_id: await ownWorkspaceOf(anna.id),
          first_name,
          last_name: 'X',
          email: uniqueEmail('n'),
          color: '#000000',
          initials: 'X',
        });
        expect(error?.code).toBe('23514');
      }
    });
  });

  describe('task RPCs', () => {
    it('create and update a task with assignees', async () => {
      const annas = await contactOf(anna.id);
      const bens = await contactOf(ben.id, shared);
      const task = await createTask(anna.client, 'With assignees', [annas!.id]);

      const { error } = await ben.client.rpc('update_task_with_contacts', {
        p_task_id: task.id,
        expected_version: task.version,
        task_data: { title: 'Renamed' },
        contact_ids: [bens!.id],
      });
      expect(error).toBeNull();

      const { data } = await anna.client
        .from('task_contacts')
        .select('contact_id')
        .eq('task_id', task.id);
      expect(data).toEqual([{ contact_id: bens!.id }]);
    });

    it('stores empty subtasks and files as arrays, never null', async () => {
      const task = await createTask(anna.client, 'Defaults');
      expect(task.subtasks).toEqual([]);
      expect(task.files).toEqual([]);
    });
  });
});
