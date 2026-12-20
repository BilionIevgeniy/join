import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JoinSupabaseClient } from '@core/supabase/supabase-client';
import { MailLinkRepository } from './mail-link.repository';

describe('MailLinkRepository', () => {
  const auth = {
    resetPasswordForEmail: vi.fn(),
    resend: vi.fn(),
    verifyOtp: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
  };
  const rpc = vi.fn();
  const repository = new MailLinkRepository(
    { auth, rpc } as unknown as JoinSupabaseClient,
    'https://join.example',
  );

  beforeEach(() => {
    vi.resetAllMocks();
    for (const call of [...Object.values(auth), rpc]) call.mockResolvedValue({ error: null });
  });

  it('asks for mails whose links lead back to this app', async () => {
    await repository.sendReset('anna@example.com');
    await repository.resendConfirmation('anna@example.com');

    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('anna@example.com', {
      redirectTo: 'https://join.example',
    });
    expect(auth.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'anna@example.com',
      options: { emailRedirectTo: 'https://join.example' },
    });
  });

  it('opens a link with its token', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });

    expect(await repository.open('recovery', 'abc')).toBe('u1');
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: 'recovery', token_hash: 'abc' });

    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: null });
    await expect(repository.open('signup', 'abc')).rejects.toMatchObject({ code: 'unknown' });
  });

  it.each([
    ['sendReset', () => repository.sendReset('a@example.com')],
    ['resendConfirmation', () => repository.resendConfirmation('a@example.com')],
    ['open', () => repository.open('signup', 'abc')],
    ['savePassword', () => repository.savePassword('Secret-1!')],
    ['proveAddress', () => repository.proveAddress()],
    ['close', () => repository.close('global')],
  ])('%s reports a failed request', async (_name, call) => {
    for (const mock of [...Object.values(auth), rpc]) {
      mock.mockResolvedValue({ data: { user: null }, error: new Error('Failed to fetch') });
    }
    await expect(call()).rejects.toMatchObject({ code: 'unknown' });
  });
});
