import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { SUPABASE } from '@core/supabase/supabase-client';
import { CurrentUser } from '@core/models/current-user.model';
import { AuthService } from './auth.service';
import { ToastService } from '@shared/ui/toast/toast.service';

const guestContact: CurrentUser = {
  id: 'c-guest',
  first_name: 'Guest',
  last_name: '',
  color: '#9327FF',
  initials: 'G',
};

function fakeSupabase(findOwnContact: (authUserId: string) => Promise<unknown>) {
  return {
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({ maybeSingle: () => findOwnContact(id) }),
      }),
    }),
    auth: {
      getSession: vi.fn(),
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      signInAnonymously: vi.fn(),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  };
}

describe('AuthService', () => {
  let supabase: ReturnType<typeof fakeSupabase>;
  let findOwnContact: ReturnType<typeof vi.fn<(authUserId: string) => Promise<unknown>>>;
  let toast: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let service: AuthService;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    findOwnContact = vi.fn();
    supabase = fakeSupabase(findOwnContact);
    toast = { success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SUPABASE, useValue: supabase },
        { provide: ToastService, useValue: toast },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service = TestBed.inject(AuthService);
  });

  describe('signInAsGuest', () => {
    it('starts an anonymous session and loads the Guest contact', async () => {
      supabase.auth.signInAnonymously.mockResolvedValue({
        data: { user: { id: 'u-anon', is_anonymous: true } },
        error: null,
      });
      findOwnContact.mockResolvedValue({ data: guestContact, error: null });

      expect(await service.signInAsGuest()).toBe(true);
      expect(findOwnContact).toHaveBeenCalledWith('u-anon');
      expect(service.currentUser()).toEqual(guestContact);
      expect(service.isGuest()).toBe(true);
    });

    it('says in plain words when the demo rate limit is reached', async () => {
      supabase.auth.signInAnonymously.mockResolvedValue({
        data: { user: null },
        error: new AuthApiError('Request rate limit reached', 429, 'over_request_rate_limit'),
      });

      expect(await service.signInAsGuest()).toBe(false);
      expect(toast.error).toHaveBeenCalledWith(
        'Too many demo sessions from this network. Please try again later.',
      );
      expect(service.isLoggedIn()).toBe(false);
    });

    it('is pending while the request runs', async () => {
      let finish!: (value: unknown) => void;
      supabase.auth.signInAnonymously.mockReturnValue(new Promise((resolve) => (finish = resolve)));

      const result = service.signInAsGuest();
      expect(service.isLoading()).toBe(true);
      finish({ data: { user: null }, error: new Error('down') });
      await result;
      expect(service.isLoading()).toBe(false);
    });
  });

  describe('signIn', () => {
    it('says the credentials are wrong only when the server says so', async () => {
      supabase.auth.signInWithPassword.mockResolvedValue({
        data: { user: null },
        error: new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
      });

      await service.signIn('anna@example.com', 'wrong');

      expect(toast.error).toHaveBeenCalledWith('Email or password is incorrect.');
    });

    it.each([
      [
        'a request that never reached the server',
        new AuthRetryableFetchError('Failed to fetch', 0),
        'Could not reach the server. Please try again.',
      ],
      [
        'an unconfirmed email',
        new AuthApiError('Email not confirmed', 400, 'email_not_confirmed'),
        'Please confirm your email address first.',
      ],
      [
        'the rate limit',
        new AuthApiError('Too many requests', 429, 'over_request_rate_limit'),
        'Too many attempts. Please try again later.',
      ],
      ['an unexpected answer', new Error('Unexpected'), 'Sign-in failed. Please try again.'],
    ])('names %s in plain words', async (_case, error, message) => {
      supabase.auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error,
      });

      await service.signIn('anna@example.com', 'Secret-1!');

      expect(toast.error).toHaveBeenCalledWith(message);
    });
  });

  describe('signUp', () => {
    it('passes the names as metadata for the database trigger, and creates no contact itself', async () => {
      supabase.auth.signUp.mockResolvedValue({
        data: { user: { id: 'u1' }, session: { user: { id: 'u1', is_anonymous: false } } },
        error: null,
      });
      findOwnContact.mockResolvedValue({ data: guestContact, error: null });

      expect(await service.signUp('Anna', 'Arendt', 'anna@example.com', 'Secret-1!')).toBe(true);
      expect(supabase.auth.signUp).toHaveBeenCalledWith({
        email: 'anna@example.com',
        password: 'Secret-1!',
        options: { data: { first_name: 'Anna', last_name: 'Arendt' } },
      });
      expect(service.isGuest()).toBe(false);
    });

    it('asks to confirm the email when sign-up returns no session', async () => {
      supabase.auth.signUp.mockResolvedValue({
        data: { user: { id: 'u1' }, session: null },
        error: null,
      });

      await service.signUp('Anna', 'Arendt', 'anna@example.com', 'Secret-1!');

      expect(findOwnContact).not.toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith(
        'Almost done: please confirm your email address, then log in.',
      );
    });
  });

  describe('loadSession', () => {
    it('drops a stored session on this device when its contact no longer exists', async () => {
      supabase.auth.getSession.mockResolvedValue({
        data: { session: { user: { id: 'u-gone', is_anonymous: true } } },
      });
      findOwnContact.mockResolvedValue({ data: null, error: null });

      await service.loadSession();

      expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(service.isLoggedIn()).toBe(false);
      expect(service.isGuest()).toBe(false);
    });
  });

  it('keeps the session when loading the contact fails', async () => {
    supabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { id: 'u-anon', is_anonymous: true } } },
    });
    findOwnContact.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });

    await service.loadSession();

    expect(supabase.auth.signOut).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Could not load your data. Please try again.');
    expect(service.isLoggedIn()).toBe(false);
  });

  it('signs out through Supabase for a demo user too', async () => {
    supabase.auth.signInAnonymously.mockResolvedValue({
      data: { user: { id: 'u-anon', is_anonymous: true } },
      error: null,
    });
    findOwnContact.mockResolvedValue({ data: guestContact, error: null });
    await service.signInAsGuest();

    await service.signOut();

    expect(supabase.auth.signOut).toHaveBeenCalledWith();
    expect(service.authUserId()).toBeNull();
    expect(service.currentUser()).toBeNull();
    expect(service.isGuest()).toBe(false);
  });

  it('removes the session from this device when the server cannot be reached', async () => {
    const offline = { error: new AuthRetryableFetchError('Failed to fetch', 0) };
    supabase.auth.signOut.mockResolvedValue(offline);

    await service.signOut();

    expect(supabase.auth.signOut.mock.calls).toEqual([[], [{ scope: 'local' }]]);
    expect(service.isLoggedIn()).toBe(false);
    expect(toast.success).toHaveBeenCalledWith('You have been signed out on this device.');
  });

  it('signs out once when the server answers', async () => {
    await service.signOut();

    expect(supabase.auth.signOut.mock.calls).toEqual([[]]);
    expect(toast.success).toHaveBeenCalledWith('You have been signed out.');
  });
});
