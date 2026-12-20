import { describe, expect, it } from 'vitest';
import { FunctionsHttpError } from '@supabase/supabase-js';
import {
  adminClient,
  anonClient,
  contactOf,
  createTask,
  ownWorkspaceOf,
  registeredUser,
  shareWorkspace,
} from './helpers';

async function exists(userId: string): Promise<boolean> {
  const { data } = await adminClient().auth.admin.getUserById(userId);
  return !!data.user;
}

async function statusOf(error: unknown): Promise<number | undefined> {
  return error instanceof FunctionsHttpError ? (error.context as Response).status : undefined;
}

// The course-phase function deleted any account whose id it was sent, without a session.
describe('delete-user Edge Function', () => {
  it('refuses a request without a session', async () => {
    const target = await registeredUser('Target');
    const { error } = await anonClient().functions.invoke('delete-user', {
      body: { auth_user_id: target.id },
    });
    expect(await statusOf(error)).toBe(401);
    expect(await exists(target.id)).toBe(true);
  });

  it('refuses a copy of the token once the user has signed out', async () => {
    const user = await registeredUser('Signedout');
    const { data } = await user.client.auth.getSession();
    const token = data.session!.access_token;
    await user.client.auth.signOut();

    const { error } = await anonClient().functions.invoke('delete-user', {
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(await statusOf(error)).toBe(401);
    expect(await exists(user.id)).toBe(true);
  });

  it("refuses another user's id and deletes nobody", async () => {
    const caller = await registeredUser('Caller');
    const target = await registeredUser('Target');
    const { error } = await caller.client.functions.invoke('delete-user', {
      body: { auth_user_id: target.id },
    });
    expect(await statusOf(error)).toBe(403);
    expect(await exists(target.id)).toBe(true);
    expect(await exists(caller.id)).toBe(true);
  });

  it("deletes the caller's own account with its contact, and the shared tasks stay", async () => {
    const leaver = await registeredUser('Leaver');
    const colleague = await registeredUser('Colleague');
    const shared = await shareWorkspace(colleague, leaver);
    const contact = await contactOf(leaver.id, shared);
    const own = await ownWorkspaceOf(leaver.id);
    const task = await createTask(colleague.client, 'Stays after the account is gone');
    const { error } = await leaver.client.functions.invoke('delete-user', {
      body: { auth_user_id: leaver.id },
    });
    expect(error).toBeNull();
    expect(await exists(leaver.id)).toBe(false);

    const { data } = await adminClient().from('tasks').select('id').eq('id', task.id);
    expect(data).toHaveLength(1);
    const { data: contacts } = await adminClient()
      .from('contacts')
      .select('id')
      .eq('id', contact!.id);
    expect(contacts).toEqual([]);
    // Nobody else was in it: a workspace without members would keep data nobody can reach.
    const { data: workspaces } = await adminClient().from('workspaces').select('id').eq('id', own);
    expect(workspaces).toEqual([]);
  });

  it('refuses an owner whose workspace has other members, until they hand it over', async () => {
    const owner = await registeredUser('Owner');
    const colleague = await registeredUser('Colleague');
    const shared = await shareWorkspace(owner, colleague);
    const refused = await owner.client.functions.invoke('delete-user');
    expect(await statusOf(refused.error)).toBe(409);
    expect(await exists(owner.id)).toBe(true);

    await owner.client.rpc('transfer_ownership', {
      p_workspace_id: shared,
      p_user_id: colleague.id,
    });
    expect((await owner.client.functions.invoke('delete-user')).error).toBeNull();
    expect(await exists(owner.id)).toBe(false);
  });
});
