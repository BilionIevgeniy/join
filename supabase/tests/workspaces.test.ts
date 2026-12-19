import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  anonClient,
  demoUser,
  ownWorkspaceOf,
  registeredUser,
  TestUser,
} from './helpers';

type Role = 'owner' | 'member';

/** A workspace with the given members, made as the service role. */
async function workspaceOf(members: [TestUser, Role][]): Promise<string> {
  const { data, error } = await adminClient()
    .from('workspaces')
    .insert({ name: 'Team' })
    .select('id')
    .single();
  if (error) throw error;
  const rows = members.map(([user, role]) => ({ workspace_id: data.id, user_id: user.id, role }));
  const added = await adminClient().from('workspace_members').insert(rows);
  if (added.error) throw added.error;
  return data.id;
}

async function exists(workspaceId: string): Promise<boolean> {
  const { data, error } = await adminClient().from('workspaces').select('id').eq('id', workspaceId);
  if (error) throw error;
  return data.length > 0;
}

describe('workspaces', () => {
  let anna: TestUser;
  let ben: TestUser;
  let stranger: TestUser;
  let workspaceId: string;

  beforeAll(async () => {
    anna = await registeredUser('Anna', 'Owner');
    ben = await registeredUser('Ben', 'Member');
    stranger = await registeredUser('Stranger');
    workspaceId = await workspaceOf([
      [anna, 'owner'],
      [ben, 'member'],
    ]);
  });

  it('are readable by every member, with all members', async () => {
    for (const { client } of [anna, ben]) {
      const { data: workspaces } = await client
        .from('workspaces')
        .select('id')
        .eq('id', workspaceId);
      expect(workspaces).toHaveLength(1);
      const { data: members } = await client
        .from('workspace_members')
        .select('user_id, role')
        .eq('workspace_id', workspaceId);
      expect(members).toHaveLength(2);
      expect(members).toContainEqual({ user_id: anna.id, role: 'owner' });
      expect(members).toContainEqual({ user_id: ben.id, role: 'member' });
    }
  });

  it('show a stranger and a demo visitor nothing, also by id', async () => {
    for (const { client } of [stranger, await demoUser()]) {
      const workspaces = await client.from('workspaces').select('id').eq('id', workspaceId);
      expect(workspaces).toMatchObject({ error: null, data: [] });
      const members = await client
        .from('workspace_members')
        .select('user_id')
        .eq('workspace_id', workspaceId);
      expect(members).toMatchObject({ error: null, data: [] });
    }
  });

  it('are closed without a session', async () => {
    for (const table of ['workspaces', 'workspace_members'] as const) {
      const { error } = await anonClient().from(table).select('*');
      expect(error?.code).toBe('42501');
    }
  });

  it('cannot be written by a client, not even by the owner', async () => {
    const attempts = [
      anna.client.from('workspaces').insert({ name: 'Mine' }),
      anna.client.from('workspaces').update({ name: 'Renamed' }).eq('id', workspaceId),
      anna.client.from('workspaces').delete().eq('id', workspaceId),
      stranger.client
        .from('workspace_members')
        .insert({ workspace_id: workspaceId, user_id: stranger.id, role: 'owner' }),
      ben.client.from('workspace_members').update({ role: 'owner' }).eq('user_id', ben.id),
      anna.client.from('workspace_members').delete().eq('user_id', ben.id),
    ];
    for (const attempt of attempts) expect((await attempt).error?.code).toBe('42501');
  });

  it.each(['', '   ', 'x'.repeat(81), '<b>Team</b>'])('refuse the name "%s"', async (name) => {
    const { error } = await adminClient().from('workspaces').insert({ name });
    expect(error?.code).toBe('23514');
  });

  it('end the access of a removed member at once', async () => {
    const leaver = await registeredUser('Leaver');
    const id = await workspaceOf([
      [anna, 'owner'],
      [leaver, 'member'],
    ]);
    await adminClient().from('workspace_members').delete().eq('user_id', leaver.id);

    const { data } = await leaver.client.from('workspaces').select('id').eq('id', id);
    expect(data).toEqual([]);
  });

  // Through the Auth API, as its database role has no rights on these tables.
  describe('when an account is deleted', () => {
    it('keep the other members, and end the access of the token that is still valid', async () => {
      const leaver = await registeredUser('Leaver');
      const id = await workspaceOf([
        [anna, 'owner'],
        [leaver, 'member'],
      ]);
      const { error } = await adminClient().auth.admin.deleteUser(leaver.id);

      expect(error).toBeNull();
      expect(await exists(id)).toBe(true);
      const seen = await leaver.client.from('workspaces').select('id').eq('id', id);
      expect(seen).toMatchObject({ error: null, data: [] });
    });

    it('go with their last member', async () => {
      const last = await registeredUser('Last');
      const id = await workspaceOf([[last, 'owner']]);
      const { error } = await adminClient().auth.admin.deleteUser(last.id);

      expect(error).toBeNull();
      expect(await exists(id)).toBe(false);
    });

    it('go with their demo visitor', async () => {
      const visitor = await demoUser();
      const id = await ownWorkspaceOf(visitor.id);
      const { error } = await adminClient().auth.admin.deleteUser(visitor.id);

      expect(error).toBeNull();
      expect(await exists(id)).toBe(false);
    });
  });

  it('go when the last two members leave at the same time', async () => {
    for (let i = 0; i < 5; i++) {
      const id = await workspaceOf([
        [anna, 'owner'],
        [ben, 'member'],
      ]);
      const leave = (user: TestUser) =>
        adminClient()
          .from('workspace_members')
          .delete()
          .eq('workspace_id', id)
          .eq('user_id', user.id);
      const results = await Promise.all([leave(anna), leave(ben)]);

      expect(results.map(({ error }) => error)).toEqual([null, null]);
      expect(await exists(id)).toBe(false);
    }
  });
});
