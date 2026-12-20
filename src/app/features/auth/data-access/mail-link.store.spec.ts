import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { AUTH_REPOSITORY } from './auth.repository';
import { MAIL_LINK_REPOSITORY } from './mail-link.repository';
import { MailLinkStore } from './mail-link.store';

const offline = new DataError('network', null);

describe('MailLinkStore', () => {
  const repository = {
    open: vi.fn(),
    savePassword: vi.fn(),
    proveAddress: vi.fn(),
    close: vi.fn(),
  };
  const app = { storedAccount: vi.fn(), forgetSession: vi.fn() };
  let store: InstanceType<typeof MailLinkStore>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    repository.open.mockResolvedValue('u-anna');
    repository.savePassword.mockResolvedValue(undefined);
    repository.proveAddress.mockResolvedValue(undefined);
    repository.close.mockResolvedValue(undefined);
    app.storedAccount.mockResolvedValue(null);
    app.forgetSession.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        MailLinkStore,
        { provide: MAIL_LINK_REPOSITORY, useValue: repository },
        { provide: AUTH_REPOSITORY, useValue: app },
      ],
    });
    store = TestBed.inject(MailLinkStore);
    store.take('token-1');
  });

  it('confirms an address with the password typed there', async () => {
    expect(await store.use('signup', 'Secret-1!')).toBeNull();

    expect(repository.open).toHaveBeenCalledExactlyOnceWith('signup', 'token-1');
    // Before the proof: whoever registered the address first must be out by then.
    expect(repository.savePassword).toHaveBeenCalledWith('Secret-1!');
    expect(repository.savePassword).toHaveBeenCalledBefore(repository.proveAddress);
    expect(store.isDone()).toBe(true);
  });

  it('takes the password the account has already, but only after a sign-up', async () => {
    repository.savePassword.mockRejectedValue(new DataError('same-password', null));
    expect(await store.use('signup', 'Secret-1!')).toBeNull();

    store.take('token-2');
    expect(await store.use('recovery', 'Secret-1!')).toBe(
      'This is your current password. Please choose another one.',
    );
    expect(repository.proveAddress).toHaveBeenCalledOnce();
  });

  it('says after a confirmation that somebody else is signed in here', async () => {
    app.storedAccount.mockResolvedValue({ id: 'u-ben', isAnonymous: true });

    await store.use('signup', 'Secret-1!');

    expect(store.isSomeoneElseHere()).toBe(true);
    expect(app.forgetSession).not.toHaveBeenCalled();
  });

  it('says that a link has expired, until another one is opened', async () => {
    repository.open.mockRejectedValue(new DataError('link-expired', null));

    expect(await store.use('signup', 'Secret-1!')).toBe(
      'This link has expired or was used already.',
    );
    expect(store.isExpired()).toBe(true);

    store.take('token-2');
    expect(store.isExpired()).toBe(false);
    expect(store.isDone()).toBe(false);
  });

  describe('a new password', () => {
    it.each([
      ['opening the link', 'open', { open: 2, savePassword: 1, proveAddress: 1 }],
      ['saving the password', 'savePassword', { open: 1, savePassword: 2, proveAddress: 1 }],
      ['proving the address', 'proveAddress', { open: 1, savePassword: 1, proveAddress: 2 }],
    ] as const)('goes on where it stopped, after %s failed', async (_what, step, calls) => {
      repository[step].mockRejectedValueOnce(offline);
      expect(await store.use('recovery', 'Secret-1!')).not.toBeNull();
      expect(store.isDone()).toBe(false);

      expect(await store.use('recovery', 'Secret-1!')).toBeNull();

      expect(store.isDone()).toBe(true);
      for (const [name, count] of Object.entries(calls)) {
        expect(repository[name as keyof typeof calls]).toHaveBeenCalledTimes(count);
      }
      expect(repository.close).toHaveBeenCalledExactlyOnceWith('global');
    });

    it('is the one typed last, when only the proof had failed before', async () => {
      // A failed RPC has no code of its own.
      repository.proveAddress.mockRejectedValueOnce(new DataError('unknown', null));
      expect(await store.use('recovery', 'Secret-1!')).toBe(
        'Your password is saved, but your address could not be confirmed. Please try again.',
      );

      expect(await store.use('recovery', 'Secret-2!')).toBeNull();
      expect(repository.savePassword.mock.calls).toEqual([['Secret-1!'], ['Secret-2!']]);
      expect(repository.open).toHaveBeenCalledOnce();
    });

    it('can be another one after the first was refused', async () => {
      repository.savePassword.mockRejectedValueOnce(new DataError('same-password', null));
      expect(await store.use('recovery', 'Secret-1!')).toBe(
        'This is your current password. Please choose another one.',
      );

      expect(await store.use('recovery', 'Secret-2!')).toBeNull();
      expect(repository.savePassword).toHaveBeenLastCalledWith('Secret-2!');
    });

    it('is saved, even when the other devices could not be signed out', async () => {
      repository.close.mockRejectedValue(offline);
      app.storedAccount.mockRejectedValue(new Error('storage is gone'));

      expect(await store.use('recovery', 'Secret-1!')).toBeNull();
      expect(store.isDone()).toBe(true);
    });

    it('ends the session of the same account in this browser', async () => {
      app.storedAccount.mockResolvedValue({ id: 'u-anna', isAnonymous: false });
      await store.use('recovery', 'Secret-1!');

      expect(app.forgetSession).toHaveBeenCalledOnce();
      expect(store.isSomeoneElseHere()).toBe(false);
    });

    it('leaves somebody else signed in, and says so', async () => {
      app.storedAccount.mockResolvedValue({ id: 'u-ben', isAnonymous: false });
      await store.use('recovery', 'Secret-1!');

      expect(app.forgetSession).not.toHaveBeenCalled();
      expect(store.isSomeoneElseHere()).toBe(true);
    });
  });
});
