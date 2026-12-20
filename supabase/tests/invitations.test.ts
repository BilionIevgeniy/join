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

const invite = (client: Client, workspaceId: string, email: string) =>
  client.rpc('invite_member', { p_workspace_id: workspaceId, p_email: email });

/** Reads the open invitations of a user, as the inbox does. */
async function inbox({ client }: TestUser) {
  const { data, error } = await client.rpc('my_invitations');
  if (error) throw error;
  return data;
}

describe('invitations', () => {
  let owner: TestUser;
  let workspaceId: string;

  beforeAll(async () => {
    owner = await provenUser('Olivia');
    workspaceId = await ownWorkspaceOf(owner.id);
  });

  /** Invites a user and returns the id of the invitation, as their inbox shows it. */
  async function invited(user: TestUser): Promise<string> {
    const { error } = await invite(owner.client, workspaceId, user.email);
    if (error) throw error;
    return (await inbox(user))[0].id;
  }

  it('bring a person into the workspace once they accept, not before', async () => {
    const task = await createTask(owner.client, 'For the team');
    const guest = await provenUser('Gina');
    const id = await invited(guest);

    expect(await inbox(guest)).toEqual([
      {
        id,
        workspace_name: "Olivia's workspace",
        inviter_name: 'Olivia Tester',
        expires_at: expect.any(String),
      },
    ]);
    const before = await guest.client.from('tasks').select('id').eq('id', task.id);
    expect(before.data).toEqual([]);

    const accepted = await guest.client.rpc('accept_invitation', { p_id: id });

    expect(accepted).toMatchObject({ error: null, data: workspaceId });
    const after = await guest.client.from('tasks').select('id').eq('id', task.id);
    expect(after.data).toHaveLength(1);
    expect(await inbox(guest)).toEqual([]);
    expect(await contactOf(guest.id, workspaceId)).toMatchObject({
      first_name: 'Gina',
      email: guest.email,
    });
    const { data } = await owner.client
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', guest.id);
    expect(data).toEqual([{ role: 'member' }]);
  });

  it('link the contact the owner had added for the address, with its tasks', async () => {
    const guest = await provenUser('Greta');
    const { data: added } = await owner.client
      .from('contacts')
      .insert({
        workspace_id: workspaceId,
        first_name: 'G.',
        last_name: 'From work',
        email: guest.email.toUpperCase(),
        phone: '+49 30 7',
        color: '#000000',
        initials: 'GF',
      })
      .select('id')
      .single();
    const task = await createTask(owner.client, 'Planned for Greta', [added!.id]);

    await guest.client.rpc('accept_invitation', { p_id: await invited(guest) });

    expect(await contactOf(guest.id, workspaceId)).toMatchObject({
      id: added!.id,
      first_name: 'Greta',
      last_name: 'Tester',
      email: guest.email,
      phone: '+49 30 7',
    });
    const { data } = await guest.client
      .from('task_contacts')
      .select('contact_id')
      .eq('task_id', task.id);
    expect(data).toEqual([{ contact_id: added!.id }]);
  });

  it('give the same answer whether the address has an account or not', async () => {
    const existing = await provenUser('Known');
    const [known, unknown] = [
      await invite(owner.client, workspaceId, existing.email),
      await invite(owner.client, workspaceId, uniqueEmail('unknown')),
    ];
    expect(known).toEqual(unknown);
    expect(known.error).toBeNull();
  });

  // Whoever signs up with an invited address first must not get in (while Auth confirms nobody).
  it('stay hidden from an account that has not proven the address', async () => {
    const squatter = await registeredUser('Squatter');
    await invite(owner.client, workspaceId, squatter.email);
    expect(await inbox(squatter)).toEqual([]);

    const { data } = await adminClient()
      .from('workspace_invitations')
      .select('id')
      .eq('email', squatter.email)
      .single();
    for (const answer of ['accept_invitation', 'decline_invitation'] as const) {
      const { error } = await squatter.client.rpc(answer, { p_id: data!.id });
      expect(error?.code).toBe('P0002');
    }
    // Nor may deleting that account cancel what was sent to the real owner of the address.
    await adminClient().auth.admin.deleteUser(squatter.id);
    const kept = await adminClient()
      .from('workspace_invitations')
      .select('id')
      .eq('email', squatter.email);
    expect(kept.data).toHaveLength(1);
  });

  it('cannot be read, accepted or declined by anyone else', async () => {
    const guest = await provenUser('Gabi');
    const id = await invited(guest);
    const other = await provenUser('Other');

    expect(await inbox(other)).toEqual([]);
    for (const answer of ['accept_invitation', 'decline_invitation'] as const) {
      for (const p_id of [id, crypto.randomUUID()]) {
        expect((await other.client.rpc(answer, { p_id })).error?.code).toBe('P0002');
      }
    }
    for (const { client } of [other, guest, owner]) {
      const { error } = await client.from('workspace_invitations').select('email');
      expect(error?.code).toBe('42501');
    }
    expect((await anonClient().rpc('my_invitations')).error?.code).toBe('42501');
    expect(await inbox(guest)).toHaveLength(1);
  });

  it('can be declined, and sent again', async () => {
    const guest = await provenUser('Gero');
    const { error } = await guest.client.rpc('decline_invitation', { p_id: await invited(guest) });
    expect(error).toBeNull();
    expect(await inbox(guest)).toEqual([]);
    const { data } = await guest.client.from('workspaces').select('id').eq('id', workspaceId);
    expect(data).toEqual([]);

    await invite(owner.client, workspaceId, guest.email);
    expect(await inbox(guest)).toHaveLength(1);
  });

  it('end after 14 days, and inviting again renews them', async () => {
    const guest = await provenUser('Gila');
    const id = await invited(guest);
    await adminClient()
      .from('workspace_invitations')
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', id);
    expect(await inbox(guest)).toEqual([]);
    const late = await guest.client.rpc('accept_invitation', { p_id: id });
    expect(late.error?.code).toBe('P0002');

    await invite(owner.client, workspaceId, guest.email);
    const [renewed] = await inbox(guest);
    const days = (Date.parse(renewed.expires_at) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
  });

  it('let only one of two parallel answers through', async () => {
    const guest = await provenUser('Gus');
    const id = await invited(guest);
    const answers = await Promise.all([
      guest.client.rpc('accept_invitation', { p_id: id }),
      guest.client.rpc('accept_invitation', { p_id: id }),
    ]);
    expect(answers.map(({ error }) => error?.code ?? 'joined').sort()).toEqual(['P0002', 'joined']);
  });

  it('are refused for a member, and for an address that is none', async () => {
    const own = await invite(owner.client, workspaceId, owner.email.toUpperCase());
    expect(own.error?.code).toBe('JN002');
    const invalid = await invite(owner.client, workspaceId, 'not-an-address');
    expect(invalid.error?.code).toBe('23514');
  });

  it('are limited to 20 open ones; an expired one does not count', async () => {
    const busy = await provenUser('Busy');
    const own = await ownWorkspaceOf(busy.id);
    const emails = Array.from({ length: 24 }, (_, i) => uniqueEmail(`guest${i}`));
    const results = await Promise.all(emails.map((email) => invite(busy.client, own, email)));
    const codes = results.map(({ error }) => error?.code ?? 'sent');
    expect(codes.filter((code) => code === 'sent')).toHaveLength(20);
    expect(codes.filter((code) => code === 'JN003')).toHaveLength(4);

    const sent = emails[codes.indexOf('sent')];
    expect((await invite(busy.client, own, sent)).error).toBeNull();
    await adminClient()
      .from('workspace_invitations')
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('workspace_id', own)
      .eq('email', sent);
    expect((await invite(busy.client, own, uniqueEmail('late'))).error).toBeNull();
  });

  it('go with the account of the invitee and of the inviter', async () => {
    const guest = await provenUser('Gone');
    const inviter = await provenUser('Inviter');
    await invite(owner.client, workspaceId, guest.email);
    await invite(inviter.client, await ownWorkspaceOf(inviter.id), uniqueEmail('someone'));
    for (const { id } of [guest, inviter]) {
      const { error } = await adminClient().auth.admin.deleteUser(id);
      expect(error).toBeNull();
    }
    const { data } = await adminClient()
      .from('workspace_invitations')
      .select('id')
      .or(`email.eq.${guest.email},invited_by.eq.${inviter.id}`);
    expect(data).toEqual([]);
  });
});

// The app shows these actions by the same rules (permissions.ts); the database decides.
describe('who may do what in a workspace', () => {
  let owner: TestUser;
  let member: TestUser;
  let colleague: TestUser;
  let stranger: TestUser;
  let workspaceId: string;

  beforeAll(async () => {
    owner = await provenUser('Oskar');
    member = await provenUser('Mona');
    colleague = await provenUser('Carl');
    stranger = await provenUser('Stranger');
    workspaceId = await shareWorkspace(owner, member);
    await shareWorkspace(owner, colleague);
  });

  const remove = (client: Client, userId: string) =>
    client.rpc('remove_member', { p_workspace_id: workspaceId, p_user_id: userId });
  const leave = (client: Client) => client.rpc('leave_workspace', { p_workspace_id: workspaceId });

  it('a member and a stranger cannot invite or remove', async () => {
    for (const { client } of [member, stranger]) {
      expect((await invite(client, workspaceId, uniqueEmail('x'))).error?.code).toBe('42501');
      expect((await remove(client, colleague.id)).error?.code).toBe('42501');
    }
  });

  it('a demo visitor and an owner without a proven address cannot invite', async () => {
    for (const user of [await demoUser(), await registeredUser('Unproven')]) {
      const own = await ownWorkspaceOf(user.id);
      expect((await invite(user.client, own, uniqueEmail('x'))).error?.code).toBe('JN001');
    }
  });

  it('the owner cannot leave or remove themselves, a stranger has nothing to leave', async () => {
    expect((await leave(owner.client)).error?.code).toBe('JN004');
    expect((await remove(owner.client, owner.id)).error?.code).toBe('JN004');
    expect((await leave(stranger.client)).error?.code).toBe('P0002');
    expect((await remove(owner.client, stranger.id)).error?.code).toBe('P0002');
  });

  it('the owner removes a member, and a member leaves; their contacts go, the tasks stay', async () => {
    for (const [user, end] of [
      [member, () => remove(owner.client, member.id)],
      [colleague, () => leave(colleague.client)],
    ] as const) {
      const contact = await contactOf(user.id, workspaceId);
      const task = await createTask(owner.client, 'Stays', [contact!.id]);

      expect((await end()).error).toBeNull();

      expect(await contactOf(user.id, workspaceId)).toBeNull();
      const gone = await user.client.from('tasks').select('id').eq('id', task.id);
      expect(gone.data).toEqual([]);
      const { data } = await owner.client
        .from('tasks')
        .select('title, task_contacts(contact_id)')
        .eq('id', task.id);
      expect(data).toEqual([{ title: 'Stays', task_contacts: [] }]);
    }
  });
});

describe('a person invited at two addresses', () => {
  /** The second invitation fits the account as well, as after a change of its address. */
  async function joinedWithFirst() {
    const owner = await provenUser('Ottilie');
    const guest = await provenUser('Gundula');
    const workspaceId = await ownWorkspaceOf(owner.id);
    const second = uniqueEmail('gundula.second');
    await invite(owner.client, workspaceId, guest.email);
    await invite(owner.client, workspaceId, second);
    await guest.client.rpc('accept_invitation', { p_id: (await inbox(guest))[0].id });
    await adminClient()
      .from('workspace_invitations')
      .update({ email: guest.email })
      .eq('email', second);
    return { owner, guest, workspaceId, id: (await inbox(guest))[0].id };
  }

  it('uses the second one up without an error', async () => {
    const { guest, workspaceId, id } = await joinedWithFirst();
    const { data, error } = await guest.client.rpc('accept_invitation', { p_id: id });

    expect(error).toBeNull();
    expect(data).toBe(workspaceId);
    expect(await inbox(guest)).toEqual([]);
  });

  it('cannot come back with it after a removal', async () => {
    const { owner, guest, workspaceId, id } = await joinedWithFirst();
    await owner.client.rpc('remove_member', { p_workspace_id: workspaceId, p_user_id: guest.id });

    expect(await inbox(guest)).toEqual([]);
    const { error } = await guest.client.rpc('accept_invitation', { p_id: id });
    expect(error?.code).toBe('P0002');
  });
});

describe('creating a task in a workspace', () => {
  const task = { title: 'Here', status: 'todo', priority: 'medium', category: 'User Story' };
  const create = (client: Client, workspaceId: string, contactIds: string[] = []) =>
    client.rpc('create_task_with_contacts', {
      task_data: task,
      contact_ids: contactIds,
      p_workspace_id: workspaceId,
    });

  it('puts it where the member says, with the contacts of that workspace only', async () => {
    const owner = await registeredUser('Owen');
    const member = await registeredUser('Mila');
    const workspaceId = await shareWorkspace(owner, member);
    const here = await contactOf(member.id, workspaceId);
    const elsewhere = await contactOf(member.id);

    const { data } = await create(member.client, workspaceId, [here!.id, here!.id]);
    expect(data).toMatchObject({ workspace_id: workspaceId, version: 1 });
    const mixed = await create(member.client, workspaceId, [elsewhere!.id]);
    expect(mixed.error?.code).toBe('42501');
  });

  it('is refused in a foreign workspace', async () => {
    const owner = await registeredUser('Owen');
    const stranger = await registeredUser('Stranger');
    const { error } = await create(stranger.client, await ownWorkspaceOf(owner.id));
    expect(error?.code).toBe('42501');
  });
});
