import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JoinSupabaseClient } from '@core/supabase/supabase-client';
import { AuthRepository } from './auth.repository';

describe('AuthRepository', () => {
  const unsubscribe = vi.fn();
  const auth = {
    signUp: vi.fn(),
    signInAnonymously: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChange: vi.fn(),
  };
  const maybeSingle = vi.fn();
  const query = { eq: () => query, order: () => query, limit: vi.fn(() => query), maybeSingle };
  const from = () => ({ select: () => query });
  const repository = new AuthRepository(
    { auth, from } as unknown as JoinSupabaseClient,
    'https://join.example',
  );
  const draft = {
    firstName: 'Anna',
    lastName: 'Arendt',
    email: 'anna@example.com',
    password: 'Secret-1!',
  };

  beforeEach(() => {
    vi.resetAllMocks();
    query.limit.mockReturnValue(query);
  });

  it('passes the names as metadata for the database trigger', async () => {
    const user = { id: 'u1', is_anonymous: false };
    auth.signUp.mockResolvedValue({ data: { user, session: { user } }, error: null });

    expect(await repository.signUp(draft)).toEqual({ id: 'u1', isAnonymous: false });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'anna@example.com',
      password: 'Secret-1!',
      options: {
        data: { first_name: 'Anna', last_name: 'Arendt' },
        emailRedirectTo: 'https://join.example',
      },
    });
  });

  it('has no account to sign in while the email address is not confirmed', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null });

    expect(await repository.signUp(draft)).toBeNull();
  });

  it('marks a demo session as anonymous', async () => {
    const user = { id: 'u-anon', is_anonymous: true };
    auth.signInAnonymously.mockResolvedValue({ data: { user }, error: null });

    expect(await repository.startDemo()).toEqual({ id: 'u-anon', isAnonymous: true });
  });

  it('tells who the session belongs to after the start, until it is told to stop', () => {
    auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
    const listener = vi.fn();
    const stop = repository.onAccountChange(listener);
    const emit = auth.onAuthStateChange.mock.calls[0][0];

    emit('INITIAL_SESSION', { user: { id: 'u0' } });
    emit('SIGNED_IN', { user: { id: 'u1' } });
    emit('SIGNED_OUT', null);
    expect(listener.mock.calls).toEqual([[{ id: 'u1', isAnonymous: false }], [null]]);

    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('signs out once when the server answers', async () => {
    auth.signOut.mockResolvedValue({ error: null });

    expect(await repository.signOut()).toBe('everywhere');
    expect(auth.signOut.mock.calls).toEqual([[]]);
  });

  it('removes the session from this device when the server cannot be reached', async () => {
    auth.signOut.mockResolvedValue({ error: new AuthRetryableFetchError('Failed to fetch', 0) });

    expect(await repository.signOut()).toBe('this-device');
    expect(auth.signOut.mock.calls).toEqual([[], [{ scope: 'local' }]]);
  });

  it('gives the own contact in the names of the app', async () => {
    const row = { id: 'c1', first_name: 'Anna', last_name: 'Arendt', color: '#1', initials: 'AA' };
    maybeSingle.mockResolvedValue({ data: row, error: null });

    expect(await repository.findOwnContact('u1')).toEqual({
      id: 'c1',
      firstName: 'Anna',
      lastName: 'Arendt',
      color: '#1',
      initials: 'AA',
    });
    // One per workspace: without the limit, a second one would lock the user out.
    expect(query.limit).toHaveBeenCalledWith(1);
  });

  // The caller ends the session of an account without a contact, so the two must not mix.
  it('tells a missing contact from a failed request', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await repository.findOwnContact('u1')).toBeNull();

    maybeSingle.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    await expect(repository.findOwnContact('u1')).rejects.toMatchObject({ code: 'unknown' });
  });
});
