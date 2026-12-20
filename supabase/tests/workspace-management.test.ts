import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  anonClient,
  Client,
  contactOf,
  createTask,
  demoUser,
  ownWorkspaceOf,
  provenUser,
  registeredUser,
  shareWorkspace,
  TestUser,
  uniqueEmail,
} from './helpers';

const create = (client: Client, name: string) => client.rpc('create_workspace', { p_name: name });
const rename = (client: Client, id: string, name: string) =>
  client.rpc('rename_workspace', { p_workspace_id: id, p_name: name });
const remove = (client: Client, id: string) =>
  client.rpc('delete_workspace', { p_workspace_id: id });
const transfer = (client: Client, id: string, userId: string) =>
  client.rpc('transfer_ownership', { p_workspace_id: id, p_user_id: userId });
const pending = (client: Client, id: string) =>
  client.rpc('pending_invitations', { p_workspace_id: id });
const revoke = (client: Client, id: string, invitationId: string) =>
  client.rpc('revoke_invitation', { p_workspace_id: id, p_id: invitationId });
const leave = (client: Client, id: string) => client.rpc('leave_workspace', { p_workspace_id: id });

/** The user ids of the owners, read as the service role. */
async function ownersOf(workspaceId: string): Promise<string[]> {
  const { data, error } = await adminClient()
    .from('workspace_members')
    .select('user_id')
    .eq('workspace_id', workspaceId)
    .eq('role', 'owner');
  if (error) throw error;
  return data.map(({ user_id }) => user_id);
}

async function ownedBy(userId: string): Promise<string[]> {
  const { data, error } = await adminClient()
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('role', 'owner');
  if (error) throw error;
  return data.map(({ workspace_id }) => workspace_id);
}

async function nameOf(workspaceId: string): Promise<string | undefined> {
  const { data } = await adminClient().from('workspaces').select('name').eq('id', workspaceId);
  return data?.[0]?.name;
}

// The app shows these actions by the same rules (permissions.ts); the database decides.
describe('who may manage a workspace', () => {
  let owner: TestUser;
  let member: TestUser;
  let stranger: TestUser;
  let workspaceId: string;

  beforeAll(async () => {
    owner = await provenUser('Olga');
    member = await provenUser('Mia');
    stranger = await provenUser('Stan');
    workspaceId = await shareWorkspace(owner, member);
  });

  const everything = (client: Client, id: string) => [
    rename(client, id, 'Taken over'),
    remove(client, id),
    transfer(client, id, member.id),
    pending(client, id),
    revoke(client, id, crypto.randomUUID()),
  ];

  it('a member and a stranger cannot, and an unknown workspace gives the same answer', async () => {
    for (const [client, id] of [
      [member.client, workspaceId],
      [stranger.client, workspaceId],
      [stranger.client, crypto.randomUUID()],
    ] as const) {
      for (const attempt of everything(client, id)) {
        const { error } = await attempt;
        expect(error?.code).toBe('42501');
        expect(error?.message).toBe('Only the owner of the workspace can do this');
      }
    }
    expect(await nameOf(workspaceId)).toBe("Olga's workspace");
    expect(await ownersOf(workspaceId)).toEqual([owner.id]);
  });

  it('nobody can without a session', async () => {
    for (const attempt of [...everything(anonClient(), workspaceId), create(anonClient(), 'X')]) {
      expect((await attempt).error?.code).toBe('42501');
    }
  });

  it('a demo visitor cannot create one, or rename, delete or hand over their board', async () => {
    const visitor = await demoUser();
    const board = await ownWorkspaceOf(visitor.id);
    for (const attempt of [
      create(visitor.client, 'Without a quota'),
      rename(visitor.client, board, 'Mine'),
      remove(visitor.client, board),
      transfer(visitor.client, board, member.id),
    ]) {
      expect((await attempt).error?.code).toBe('42501');
    }
    expect(await ownedBy(visitor.id)).toEqual([board]);
  });
});

describe('creating and renaming a workspace', () => {
  it('gives the creator a new empty one, with their contact', async () => {
    const user = await registeredUser('Cora');
    const { data: id, error } = await create(user.client, '  Side project ');

    expect(error).toBeNull();
    expect(await nameOf(id!)).toBe('Side project');
    expect(await ownersOf(id!)).toEqual([user.id]);
    expect(await contactOf(user.id, id!)).toMatchObject({ first_name: 'Cora', email: user.email });
  });

  it('changes the name, and refuses what the column refuses', async () => {
    const user = await registeredUser('Rita');
    const id = await ownWorkspaceOf(user.id);
    expect((await rename(user.client, id, ' Design team ')).error).toBeNull();
    for (const name of ['', '   ', 'x'.repeat(81), '<b>Team</b>']) {
      expect((await rename(user.client, id, name)).error?.code).toBe('23514');
      expect((await create(user.client, name)).error?.code).toBe('23514');
    }
    expect(await nameOf(id)).toBe('Design team');
  });

  it('stops at ten own workspaces, also for parallel requests', async () => {
    const user = await registeredUser('Lots');
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => create(user.client, `Team ${i}`)),
    );
    const codes = results.map(({ error }) => error?.code ?? 'created');
    expect(codes.filter((code) => code === 'created')).toHaveLength(9);
    expect(codes.filter((code) => code === 'JN005')).toHaveLength(3);
  });
});

describe('deleting a workspace', () => {
  it('leaves nothing of it behind, and gives the owner a new one when it was their last', async () => {
    const owner = await provenUser('Dana');
    const member = await provenUser('Milo');
    const id = await shareWorkspace(owner, member);
    const contact = await contactOf(member.id, id);
    await createTask(owner.client, 'Goes', [contact!.id]);
    await owner.client.rpc('invite_member', { p_workspace_id: id, p_email: uniqueEmail('open') });
    // The edited name is in the contacts only, so it has to survive the last of them.
    await owner.client
      .from('contacts')
      .update({ first_name: 'Daniela' })
      .eq('auth_user_id', owner.id);

    const { data, error } = await remove(owner.client, id);

    expect(error).toBeNull();
    expect(data).toEqual([{ id: expect.any(String), name: "Daniela's workspace" }]);
    expect(await nameOf(id)).toBeUndefined();
    const tables = ['workspace_members', 'contacts', 'tasks', 'task_contacts'] as const;
    for (const table of [...tables, 'workspace_invitations' as const]) {
      const rows = await adminClient().from(table).select('workspace_id').eq('workspace_id', id);
      expect(rows).toMatchObject({ error: null, data: [] });
    }
    expect(await ownedBy(owner.id)).toEqual([data![0].id]);
    expect(await contactOf(owner.id)).toMatchObject({ first_name: 'Daniela', email: owner.email });
    expect(await ownedBy(member.id)).toHaveLength(1);
  });

  it('gives no new one to an owner who has another', async () => {
    const user = await registeredUser('Dora');
    const first = await ownWorkspaceOf(user.id);
    const { data: second } = await create(user.client, 'Second');

    expect(await remove(user.client, first)).toMatchObject({ error: null, data: [] });
    expect(await ownedBy(user.id)).toEqual([second]);
  });

  it('never leaves an account without one, also when two go at once', async () => {
    for (let i = 0; i < 5; i++) {
      const user = await registeredUser('Twice');
      const first = await ownWorkspaceOf(user.id);
      const { data: second } = await create(user.client, 'Second');
      const results = await Promise.all([first, second!].map((id) => remove(user.client, id)));

      expect(results.map(({ error }) => error)).toEqual([null, null]);
      expect(await ownedBy(user.id)).toHaveLength(1);
    }
  });
});

describe('handing over a workspace', () => {
  it('makes the member the owner; the old one stays, gets a new one and can leave', async () => {
    const owner = await provenUser('Theo');
    const member = await provenUser('Nils');
    const id = await shareWorkspace(owner, member);

    const { data, error } = await transfer(owner.client, id, member.id);

    expect(error).toBeNull();
    expect(data).toEqual([{ id: expect.any(String), name: "Theo's new workspace" }]);
    expect(await ownersOf(id)).toEqual([member.id]);
    expect((await rename(owner.client, id, 'Still mine')).error?.code).toBe('42501');
    expect((await rename(member.client, id, 'Ours')).error).toBeNull();
    expect((await leave(owner.client, id)).error).toBeNull();
    expect(await ownedBy(owner.id)).toEqual([data![0].id]);
  });

  it('is refused for oneself and for somebody who is no member', async () => {
    const owner = await provenUser('Solo');
    const stranger = await provenUser('Stranger');
    const id = await ownWorkspaceOf(owner.id);
    for (const target of [owner.id, stranger.id, crypto.randomUUID()]) {
      expect((await transfer(owner.client, id, target)).error?.code).toBe('P0002');
    }
    expect(await ownersOf(id)).toEqual([owner.id]);
    expect(await ownedBy(owner.id)).toEqual([id]);
  });

  it('leaves one owner when two handovers run at once', async () => {
    for (let i = 0; i < 5; i++) {
      const owner = await provenUser('Race');
      const [anna, ben] = [await provenUser('Anna'), await provenUser('Ben')];
      const id = await shareWorkspace(owner, anna);
      await shareWorkspace(owner, ben);
      // Two sessions of the owner, as from two tabs.
      const results = await Promise.all(
        [anna, ben].map((target) => transfer(owner.client, id, target.id)),
      );
      const codes = results.map(({ error }) => error?.code ?? 'done').sort();

      expect(codes).toEqual(['42501', 'done']);
      expect(await ownersOf(id)).toHaveLength(1);
      expect(await ownedBy(owner.id)).toHaveLength(1);
    }
  });

  it('does not block with a member who leaves at the same moment', async () => {
    for (let i = 0; i < 5; i++) {
      const owner = await provenUser('Olaf');
      const member = await provenUser('Mona');
      const id = await shareWorkspace(owner, member);
      const [given, left] = await Promise.all([
        transfer(owner.client, id, member.id),
        leave(member.client, id),
      ]);

      // Whoever came first wins: the new owner cannot leave, or the target is gone.
      const codes = [given.error?.code ?? 'done', left.error?.code ?? 'done'];
      expect([
        ['done', 'JN004'],
        ['P0002', 'done'],
      ]).toContainEqual(codes);
      expect(await ownersOf(id)).toHaveLength(1);
    }
  });

  it('leaves no workspace without an owner when the target deletes their account', async () => {
    for (let i = 0; i < 5; i++) {
      const owner = await provenUser('Otto');
      const [leaver, other] = [await provenUser('Lea'), await provenUser('Other')];
      const id = await shareWorkspace(owner, leaver);
      await shareWorkspace(owner, other);
      const [given, deleted] = await Promise.all([
        transfer(owner.client, id, leaver.id),
        adminClient().auth.admin.deleteUser(leaver.id),
      ]);

      // Either the account went first, or it owns a team now and stays.
      expect(given.error === null).toBe(deleted.error !== null);
      expect(await ownersOf(id)).toHaveLength(1);
    }
  });
});

describe('open invitations of a workspace', () => {
  it('are listed for the owner, and withdrawn with their address', async () => {
    const owner = await provenUser('Ines');
    const guest = await provenUser('Gast');
    const id = await ownWorkspaceOf(owner.id);
    const late = uniqueEmail('late');
    for (const email of [guest.email, late]) {
      await owner.client.rpc('invite_member', { p_workspace_id: id, p_email: email });
    }
    await adminClient()
      .from('workspace_invitations')
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('email', late);

    const { data } = await pending(owner.client, id);
    expect(data).toEqual([
      { id: expect.any(String), email: guest.email, expires_at: expect.any(String) },
    ]);

    expect((await revoke(owner.client, id, data![0].id)).error).toBeNull();

    expect((await pending(owner.client, id)).data).toEqual([]);
    expect((await guest.client.rpc('my_invitations')).data).toEqual([]);
    const rows = await adminClient()
      .from('workspace_invitations')
      .select('id')
      .eq('email', guest.email);
    expect(rows.data).toEqual([]);
    expect((await revoke(owner.client, id, data![0].id)).error?.code).toBe('P0002');
  });

  it('cannot be withdrawn through another workspace of the caller', async () => {
    const owner = await provenUser('Ilse');
    const other = await provenUser('Oma');
    const id = await ownWorkspaceOf(owner.id);
    const email = uniqueEmail('safe');
    await owner.client.rpc('invite_member', { p_workspace_id: id, p_email: email });
    const invitation = (await pending(owner.client, id)).data![0];

    const { error } = await revoke(other.client, await ownWorkspaceOf(other.id), invitation.id);

    expect(error?.code).toBe('P0002');
    expect((await pending(owner.client, id)).data).toHaveLength(1);
  });

  it('are either accepted or withdrawn when both happen at once', async () => {
    for (let i = 0; i < 5; i++) {
      const owner = await provenUser('Ida');
      const guest = await provenUser('Gus');
      const id = await ownWorkspaceOf(owner.id);
      await owner.client.rpc('invite_member', { p_workspace_id: id, p_email: guest.email });
      const invitation = (await pending(owner.client, id)).data![0];
      const [revoked, accepted] = await Promise.all([
        revoke(owner.client, id, invitation.id),
        guest.client.rpc('accept_invitation', { p_id: invitation.id }),
      ]);

      const codes = [revoked, accepted].map(({ error }) => error?.code ?? 'done').sort();
      expect(codes).toEqual(['P0002', 'done']);
    }
  });
});

describe('the account of an owner', () => {
  it('stays while their workspace has other members, whoever deletes it', async () => {
    const owner = await provenUser('Oda');
    const member = await provenUser('Max');
    const id = await shareWorkspace(owner, member);

    const { error } = await adminClient().auth.admin.deleteUser(owner.id);
    expect(error).not.toBeNull();
    expect(await ownersOf(id)).toEqual([owner.id]);

    await transfer(owner.client, id, member.id);
    expect((await adminClient().auth.admin.deleteUser(owner.id)).error).toBeNull();
    expect(await ownersOf(id)).toEqual([member.id]);
  });
});
