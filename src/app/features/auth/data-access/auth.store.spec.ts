import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Account } from '../domain/account.model';
import { CurrentUser } from '../domain/current-user.model';
import { AUTH_REPOSITORY } from './auth.repository';
import { AuthStore } from './auth.store';

const anna: CurrentUser = {
  id: 'c-anna',
  firstName: 'Anna',
  lastName: 'Arendt',
  color: '#FF7A00',
  initials: 'AA',
};
const account = { id: 'u-anna', isAnonymous: false };
const demoAccount = { id: 'u-anon', isAnonymous: true };
const draft = {
  firstName: 'Anna',
  lastName: 'Arendt',
  email: 'anna@example.com',
  password: 'Secret-1!',
};

describe('AuthStore', () => {
  const repository = {
    storedAccount: vi.fn(),
    signUp: vi.fn(),
    signIn: vi.fn(),
    startDemo: vi.fn(),
    signOut: vi.fn(),
    forgetSession: vi.fn(),
    findOwnContact: vi.fn(),
    onAccountChange: vi.fn(),
  };
  const stopListening = vi.fn();
  /** What auth-js tells every tab about the session of the browser. */
  const tell = (changed: Account | null) => repository.onAccountChange.mock.calls[0][0](changed);
  const toast = { error: vi.fn() };
  let store: AuthStore;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    repository.findOwnContact.mockResolvedValue(anna);
    repository.onAccountChange.mockReturnValue(stopListening);
    TestBed.configureTestingModule({
      providers: [
        { provide: AUTH_REPOSITORY, useValue: repository },
        { provide: ToastService, useValue: toast },
      ],
    });
    store = TestBed.inject(AuthStore);
  });

  describe('signInAsGuest', () => {
    it('starts a demo session and loads its contact', async () => {
      repository.startDemo.mockResolvedValue(demoAccount);

      expect(await store.signInAsGuest()).toBe(true);
      expect(repository.findOwnContact).toHaveBeenCalledWith('u-anon');
      expect(store.currentUser()).toEqual(anna);
      expect(store.isGuest()).toBe(true);
    });

    it('says in plain words when the demo rate limit is reached', async () => {
      repository.startDemo.mockRejectedValue(new DataError('rate-limited', null));

      expect(await store.signInAsGuest()).toBe(false);
      expect(store.formError()).toBe(
        'Too many demo sessions from this network. Please try again later.',
      );
      expect(store.isLoggedIn()).toBe(false);
    });
  });

  it('says why a sign-in was refused', async () => {
    repository.signIn.mockRejectedValue(new DataError('invalid-credentials', null));

    expect(await store.signIn('anna@example.com', 'wrong')).toBe(false);
    // In the form, where it stays, and not as a toast as well.
    expect(store.formError()).toBe('Email or password is incorrect.');
    expect(toast.error).not.toHaveBeenCalled();
    expect(store.currentUserId()).toBeNull();

    repository.signIn.mockResolvedValue(account);
    const next = store.signIn('anna@example.com', 'Secret-1!');
    expect(store.formError()).toBeNull();
    expect(await next).toBe(true);
  });

  describe('when the contact cannot be loaded after a sign-in', () => {
    beforeEach(() => {
      repository.findOwnContact.mockRejectedValue(new DataError('unknown', null));
    });

    it('leaves no session behind the login page for the next person', async () => {
      repository.signIn.mockResolvedValue(account);

      expect(await store.signIn('anna@example.com', 'Secret-1!')).toBe(false);
      expect(repository.forgetSession).toHaveBeenCalled();
      expect(store.formError()).toBe('Could not load your data. Please try again.');
    });

    it('keeps a demo session, which could never be opened again', async () => {
      repository.startDemo.mockResolvedValue(demoAccount);

      expect(await store.signInAsGuest()).toBe(false);
      expect(repository.forgetSession).not.toHaveBeenCalled();
    });
  });

  describe('signUp', () => {
    it('signs the new user in', async () => {
      repository.signUp.mockResolvedValue(account);

      expect(await store.signUp(draft)).toBe('signed-in');
      expect(store.currentUser()).toEqual(anna);
      expect(store.isGuest()).toBe(false);
      expect(store.currentUserId()).toBe('u-anna');
    });

    it('signs nobody in while the email address has to be confirmed', async () => {
      repository.signUp.mockResolvedValue(null);

      expect(await store.signUp(draft)).toBe('confirm-email');
      expect(repository.findOwnContact).not.toHaveBeenCalled();
      expect(store.isLoggedIn()).toBe(false);
    });

    it('says that the email address already has an account', async () => {
      repository.signUp.mockRejectedValue(new DataError('email-taken', null));

      expect(await store.signUp(draft)).toBe('failed');
      expect(store.formError()).toBe('This email is already registered. Please log in instead.');
    });
  });

  describe('applyOwnContact', () => {
    beforeEach(async () => {
      repository.storedAccount.mockResolvedValue(account);
      await store.loadSession();
    });

    it('shows the new name of the own contact in the header and the greeting', () => {
      // Their contact in another workspace has another id.
      const contact = { ...anna, id: 'c-anna-2', authUserId: 'u-anna' };
      store.applyOwnContact({ ...contact, firstName: 'Annabel' });

      expect(store.currentUser()).toEqual({ ...anna, firstName: 'Annabel' });
    });

    it('ignores the contact of someone else', () => {
      store.applyOwnContact({ ...anna, authUserId: null, firstName: 'Ben' });

      expect(store.currentUser()).toEqual(anna);
    });
  });

  describe('loadSession', () => {
    it('drops a stored session on this device when its contact no longer exists', async () => {
      repository.storedAccount.mockResolvedValue(demoAccount);
      repository.findOwnContact.mockResolvedValue(null);

      await store.loadSession();

      expect(repository.forgetSession).toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('Your session has ended. Please log in again.');
      expect(store.isLoggedIn()).toBe(false);
      expect(store.isGuest()).toBe(false);
    });

    it('keeps the session when loading the contact fails', async () => {
      repository.storedAccount.mockResolvedValue(demoAccount);
      repository.findOwnContact.mockRejectedValue(new DataError('unknown', null));

      await store.loadSession();

      expect(repository.forgetSession).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('Could not load your data. Please try again.');
      expect(store.isLoggedIn()).toBe(false);
      // The stores of other features load by this id: nothing may load behind the login page.
      expect(store.currentUserId()).toBeNull();
    });
  });

  describe('signOut', () => {
    it('forgets a demo user too', async () => {
      repository.startDemo.mockResolvedValue(demoAccount);
      repository.signOut.mockResolvedValue('everywhere');
      await store.signInAsGuest();

      expect(await store.signOut()).toBe(true);
      expect(store.sessionEnd()).toBe('everywhere');
      expect(store.currentUserId()).toBeNull();
      expect(store.currentUser()).toBeNull();
      expect(store.isGuest()).toBe(false);
    });

    it('says when only this device is signed out', async () => {
      repository.signOut.mockResolvedValue('this-device');

      expect(await store.signOut()).toBe(true);
      expect(store.sessionEnd()).toBe('this-device');
      expect(store.isLoggedIn()).toBe(false);
    });
  });

  it('offers a new confirmation mail only after a refusal for that reason', async () => {
    repository.signIn.mockRejectedValue(new DataError('email-not-confirmed', null));
    await store.signIn('anna@example.com', 'Secret-1!');
    expect(store.isUnconfirmed()).toBe(true);

    store.clearFormError();
    expect(store.isUnconfirmed()).toBe(false);
  });

  describe('the session of the browser', () => {
    beforeEach(async () => {
      repository.signIn.mockResolvedValue(account);
      await store.signIn('anna@example.com', 'Secret-1!');
    });

    it.each([
      ['a sign-out', null],
      ['a sign-in of someone else', { id: 'u-ben', isAnonymous: false }],
    ])('ends this one after %s in another tab', (_what, changed) => {
      tell(changed);

      expect(store.currentUserId()).toBeNull();
      expect(store.sessionEnd()).toBe('elsewhere');
    });

    it('changes nothing when it is the same account again', () => {
      tell({ ...account });

      expect(store.currentUser()).toBe(anna);
      expect(repository.findOwnContact).toHaveBeenCalledOnce();
    });

    it('notices that a demo has become an account', () => {
      tell({ ...account, isAnonymous: true });
      expect(store.isGuest()).toBe(true);
      tell(account);
      expect(store.isGuest()).toBe(false);
    });

    it('says itself how its own sign-out ended, and forgets that with the next sign-in', async () => {
      repository.signOut.mockImplementation(async () => {
        tell(null);
        expect(store.sessionEnd()).toBeNull();
        return 'everywhere';
      });
      await store.signOut();
      expect(store.sessionEnd()).toBe('everywhere');

      await store.signIn('anna@example.com', 'Secret-1!');
      expect(store.sessionEnd()).toBeNull();
      tell(null);
      expect(store.sessionEnd()).toBe('elsewhere');
    });

    it('stays signed in when the sign-out failed', async () => {
      repository.signOut.mockRejectedValue(new Error('storage is gone'));

      expect(await store.signOut()).toBe(false);
      expect(toast.error).toHaveBeenCalledWith('Failed to sign out.');
      expect(store.isLoggedIn()).toBe(true);
      tell(null);
      expect(store.isLoggedIn()).toBe(false);
    });
  });

  it('loads nothing when someone signs in in another tab', () => {
    tell(account);

    expect(store.isLoggedIn()).toBe(false);
    expect(repository.findOwnContact).not.toHaveBeenCalled();
  });

  it.each([
    ['ended', null],
    ['changed', { id: 'u-ben', isAnonymous: false }],
  ])('signs nobody in when the session %s while the contact loads', async (_what, changed) => {
    let arrive!: (contact: CurrentUser) => void;
    repository.signIn.mockResolvedValue(account);
    repository.findOwnContact.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    const signingIn = store.signIn('anna@example.com', 'Secret-1!');
    await vi.waitFor(() => expect(repository.findOwnContact).toHaveBeenCalled());

    tell(account);
    tell(changed);
    arrive(anna);

    expect(await signingIn).toBe(false);
    expect(store.isLoggedIn()).toBe(false);
    expect(store.formError()).toBe('Your session was changed in another tab. Please log in again.');
    // It is someone else's session by now.
    expect(repository.forgetSession).not.toHaveBeenCalled();
  });

  it('stops listening with the app', () => {
    TestBed.resetTestingModule();

    expect(stopListening).toHaveBeenCalledOnce();
  });
});
