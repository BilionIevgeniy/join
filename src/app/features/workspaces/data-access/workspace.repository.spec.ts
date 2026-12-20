import { describe, expect, it } from 'vitest';
import { fakeSupabase } from '@core/supabase/testing/fake-supabase';
import { WorkspaceRepository } from './workspace.repository';

const { signal } = new AbortController();
const serverError = { status: 500, body: { code: 'XX000', message: 'internal error' } };

describe('WorkspaceRepository', () => {
  it('loads the workspaces of one user, the first joined at the top', async () => {
    const { client, requests } = fakeSupabase({
      body: [
        { role: 'owner', workspace: { id: 'w1', name: "Anna's workspace", demo_user_id: null } },
        { role: 'owner', workspace: { id: 'w2', name: 'Demo workspace', demo_user_id: 'u1' } },
      ],
    });

    expect(await new WorkspaceRepository(client).loadOfUser('u1', signal)).toEqual([
      { id: 'w1', name: "Anna's workspace", role: 'owner', isDemo: false },
      { id: 'w2', name: 'Demo workspace', role: 'owner', isDemo: true },
    ]);
    // A member can read the other members too, so the user has to be named.
    expect(requests[0].params).toMatchObject({
      user_id: 'eq.u1',
      order: 'joined_at.asc,workspace_id.asc',
    });
  });

  it('loads the members with the names of their contacts, and one without a contact', async () => {
    const contact = {
      first_name: 'Ben',
      last_name: 'Brecht',
      email: 'ben@example.com',
      color: '#1FD7C1',
      initials: 'BB',
    };
    const { client, requests } = fakeSupabase({
      body: [
        { user_id: 'u2', role: 'member', contact },
        { user_id: 'u3', role: 'member', contact: null },
      ],
    });

    expect(await new WorkspaceRepository(client).loadMembers('w1', signal)).toEqual([
      {
        id: 'u2',
        role: 'member',
        firstName: 'Ben',
        lastName: 'Brecht',
        email: 'ben@example.com',
        color: '#1FD7C1',
        initials: 'BB',
      },
      expect.objectContaining({ id: 'u3', firstName: 'Member', email: null }),
    ]);
    expect(requests[0].params['workspace_id']).toBe('eq.w1');
  });

  it('loads the invitations, also one whose inviter has left', async () => {
    const row = { id: 'i1', workspace_name: 'Team', expires_at: '2027-01-02T10:00:00Z' };
    const { client } = fakeSupabase({
      body: [
        { ...row, inviter_name: 'Anna Arendt' },
        { ...row, id: 'i2', inviter_name: null },
      ],
    });

    expect(await new WorkspaceRepository(client).loadInvitations(signal)).toEqual([
      { id: 'i1', workspaceName: 'Team', inviterName: 'Anna Arendt', expiresAt: row.expires_at },
      { id: 'i2', workspaceName: 'Team', inviterName: '', expiresAt: row.expires_at },
    ]);
  });

  it.each([
    [
      'invite_member',
      { p_workspace_id: 'w1', p_email: 'ben@example.com' },
      (r: WorkspaceRepository) => r.invite('w1', 'ben@example.com'),
    ],
    ['accept_invitation', { p_id: 'i1' }, (r: WorkspaceRepository) => r.accept('i1')],
    ['decline_invitation', { p_id: 'i1' }, (r: WorkspaceRepository) => r.decline('i1')],
    ['leave_workspace', { p_workspace_id: 'w1' }, (r: WorkspaceRepository) => r.leave('w1')],
    [
      'remove_member',
      { p_workspace_id: 'w1', p_user_id: 'u2' },
      (r: WorkspaceRepository) => r.removeMember('w1', 'u2'),
    ],
    ['create_workspace', { p_name: 'Club' }, (r: WorkspaceRepository) => r.create('Club')],
    [
      'rename_workspace',
      { p_workspace_id: 'w1', p_name: 'Club' },
      (r: WorkspaceRepository) => r.rename('w1', 'Club'),
    ],
    [
      'revoke_invitation',
      { p_workspace_id: 'w1', p_id: 'i1' },
      (r: WorkspaceRepository) => r.revoke('w1', 'i1'),
    ],
  ])('calls %s, and throws a DataError when it fails', async (name, body, call) => {
    const { client, requests } = fakeSupabase({ body: 'w1' }, serverError);
    const repository = new WorkspaceRepository(client);

    await call(repository);
    expect(requests[0]).toMatchObject({ method: 'POST', path: `/rpc/${name}`, body });
    await expect(call(repository)).rejects.toMatchObject({ name: 'DataError', code: 'unknown' });
  });

  it.each([
    ['delete_workspace', { p_workspace_id: 'w1' }, (r: WorkspaceRepository) => r.delete('w1')],
    [
      'transfer_ownership',
      { p_workspace_id: 'w1', p_user_id: 'u2' },
      (r: WorkspaceRepository) => r.transfer('w1', 'u2'),
    ],
  ])('%s answers with the new workspace, if there is one', async (name, body, call) => {
    const { client, requests } = fakeSupabase(
      { body: [{ id: 'w9', name: "Anna's workspace" }] },
      { body: [] },
    );
    const repository = new WorkspaceRepository(client);

    expect(await call(repository)).toEqual({
      id: 'w9',
      name: "Anna's workspace",
      role: 'owner',
      isDemo: false,
    });
    expect(requests[0]).toMatchObject({ method: 'POST', path: `/rpc/${name}`, body });
    expect(await call(repository)).toBeNull();
  });

  it('loads the open invitations of a workspace', async () => {
    const { client, requests } = fakeSupabase({
      body: [{ id: 'i1', email: 'cleo@example.com', expires_at: '2027-01-02T10:00:00Z' }],
    });

    expect(await new WorkspaceRepository(client).loadPending('w1', signal)).toEqual([
      { id: 'i1', email: 'cleo@example.com', expiresAt: '2027-01-02T10:00:00Z' },
    ]);
    expect(requests[0].body).toEqual({ p_workspace_id: 'w1' });
  });

  it.each([
    ['invite', (r: WorkspaceRepository) => r.invite('w1', 'a@b.de')],
    ['loadPending', (r: WorkspaceRepository) => r.loadPending('w1', signal)],
    ['revoke', (r: WorkspaceRepository) => r.revoke('w1', 'i1')],
    ['removeMember', (r: WorkspaceRepository) => r.removeMember('w1', 'u2')],
    ['rename', (r: WorkspaceRepository) => r.rename('w1', 'Club')],
    ['delete', (r: WorkspaceRepository) => r.delete('w1')],
    ['transfer', (r: WorkspaceRepository) => r.transfer('w1', 'u2')],
  ])('%s tells a user who is not the owner apart', async (_method, call) => {
    const { client } = fakeSupabase({ status: 403, body: { code: '42501', message: 'refused' } });

    await expect(call(new WorkspaceRepository(client))).rejects.toMatchObject({
      code: 'not-owner',
    });
  });

  it.each([
    ['loadOfUser', (r: WorkspaceRepository) => r.loadOfUser('u1', signal)],
    ['loadMembers', (r: WorkspaceRepository) => r.loadMembers('w1', signal)],
    ['loadInvitations', (r: WorkspaceRepository) => r.loadInvitations(signal)],
  ])('%s throws a DataError when the server fails', async (_method, load) => {
    const { client } = fakeSupabase(serverError);

    await expect(load(new WorkspaceRepository(client))).rejects.toMatchObject({
      name: 'DataError',
    });
  });
});
