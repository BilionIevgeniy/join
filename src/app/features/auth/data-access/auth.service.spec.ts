import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { CurrentUser } from '../domain/current-user.model';
import { AUTH_REPOSITORY } from './auth.repository';
import { AuthService } from './auth.service';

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

describe('AuthService', () => {
  const repository = {
    storedAccount: vi.fn(),
    signUp: vi.fn(),
    signIn: vi.fn(),
    startDemo: vi.fn(),
    signOut: vi.fn(),
    forgetSession: vi.fn(),
    findOwnContact: vi.fn(),
  };
  const toast = { success: vi.fn(), error: vi.fn() };
  let navigate: ReturnType<typeof vi.spyOn>;
  let service: AuthService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    repository.findOwnContact.mockResolvedValue(anna);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AUTH_REPOSITORY, useValue: repository },
        { provide: ToastService, useValue: toast },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    service = TestBed.inject(AuthService);
  });

  describe('signInAsGuest', () => {
    it('starts a demo session and loads its contact', async () => {
      repository.startDemo.mockResolvedValue(demoAccount);

      expect(await service.signInAsGuest()).toBe(true);
      expect(repository.findOwnContact).toHaveBeenCalledWith('u-anon');
      expect(service.currentUser()).toEqual(anna);
      expect(service.isGuest()).toBe(true);
    });

    it('says in plain words when the demo rate limit is reached', async () => {
      repository.startDemo.mockRejectedValue(new DataError('rate-limited', null));

      expect(await service.signInAsGuest()).toBe(false);
      expect(toast.error).toHaveBeenCalledWith(
        'Too many demo sessions from this network. Please try again later.',
      );
      expect(service.isLoggedIn()).toBe(false);
    });

    it('is pending while the request runs', async () => {
      let fail!: (err: unknown) => void;
      repository.startDemo.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));

      const result = service.signInAsGuest();
      expect(service.isLoading()).toBe(true);
      fail(new DataError('unknown', null));
      await result;
      expect(service.isLoading()).toBe(false);
    });
  });

  it('stays on the login page and says why when the sign-in is refused', async () => {
    repository.signIn.mockRejectedValue(new DataError('invalid-credentials', null));

    expect(await service.signIn('anna@example.com', 'wrong')).toBe(false);
    expect(toast.error).toHaveBeenCalledWith('Email or password is incorrect.');
    expect(navigate).not.toHaveBeenCalled();
  });

  describe('signUp', () => {
    it('signs the new user in', async () => {
      repository.signUp.mockResolvedValue(account);

      expect(await service.signUp(draft)).toBe(true);
      expect(service.currentUser()).toEqual(anna);
      expect(service.isGuest()).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['summary']);
    });

    it('asks to confirm the email when there is no session yet', async () => {
      repository.signUp.mockResolvedValue(null);

      await service.signUp(draft);

      expect(repository.findOwnContact).not.toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith(
        'Almost done: please confirm your email address, then log in.',
      );
    });

    it('says that the email address already has an account', async () => {
      repository.signUp.mockRejectedValue(new DataError('email-taken', null));

      expect(await service.signUp(draft)).toBe(false);
      expect(toast.error).toHaveBeenCalledWith('This email is already registered.');
    });
  });

  describe('applyOwnContact', () => {
    beforeEach(async () => {
      repository.storedAccount.mockResolvedValue(account);
      await service.loadSession();
    });

    it('shows the new name of the own contact in the header and the greeting', () => {
      service.applyOwnContact({ ...anna, firstName: 'Annabel' });

      expect(service.currentUser()?.firstName).toBe('Annabel');
    });

    it('ignores the contact of someone else', () => {
      service.applyOwnContact({ ...anna, id: 'c-ben', firstName: 'Ben' });

      expect(service.currentUser()).toEqual(anna);
    });
  });

  describe('loadSession', () => {
    it('drops a stored session on this device when its contact no longer exists', async () => {
      repository.storedAccount.mockResolvedValue(demoAccount);
      repository.findOwnContact.mockResolvedValue(null);

      await service.loadSession();

      expect(repository.forgetSession).toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('Your session has ended. Please log in again.');
      expect(service.isLoggedIn()).toBe(false);
      expect(service.isGuest()).toBe(false);
    });

    it('keeps the session when loading the contact fails', async () => {
      repository.storedAccount.mockResolvedValue(demoAccount);
      repository.findOwnContact.mockRejectedValue(new DataError('unknown', null));

      await service.loadSession();

      expect(repository.forgetSession).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('Could not load your data. Please try again.');
      expect(service.isLoggedIn()).toBe(false);
    });
  });

  describe('signOut', () => {
    it('forgets a demo user too', async () => {
      repository.startDemo.mockResolvedValue(demoAccount);
      repository.signOut.mockResolvedValue('everywhere');
      await service.signInAsGuest();

      await service.signOut();

      expect(service.authUserId()).toBeNull();
      expect(service.currentUser()).toBeNull();
      expect(service.isGuest()).toBe(false);
      expect(toast.success).toHaveBeenCalledWith('You have been signed out.');
    });

    it('says when only this device is signed out', async () => {
      repository.signOut.mockResolvedValue('this-device');

      await service.signOut();

      expect(service.isLoggedIn()).toBe(false);
      expect(toast.success).toHaveBeenCalledWith('You have been signed out on this device.');
    });
  });
});
