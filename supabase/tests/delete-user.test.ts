import { describe, expect, it } from 'vitest';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { adminClient, anonClient, contactOf, createTask, registeredUser } from './helpers';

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
    const contact = await contactOf(leaver.id);
    const task = await createTask(leaver.client, 'Stays after the account is gone');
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
  });
});
