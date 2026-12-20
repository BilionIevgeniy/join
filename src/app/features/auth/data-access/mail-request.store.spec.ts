import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { MAIL_LINK_REPOSITORY } from './mail-link.repository';
import { MailRequestStore } from './mail-request.store';

describe('MailRequestStore', () => {
  const repository = { sendReset: vi.fn(), resendConfirmation: vi.fn() };
  let store: InstanceType<typeof MailRequestStore>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [MailRequestStore, { provide: MAIL_LINK_REPOSITORY, useValue: repository }],
    });
    store = TestBed.inject(MailRequestStore);
  });

  afterEach(() => vi.useRealTimers());

  it('waits a minute before the next mail to an address', async () => {
    expect(await store.requestReset('anan@example.com')).toBeNull();
    expect(store.sentTo()).toBe('anan@example.com');
    expect(store.waitingFor()).toBe('anan@example.com');

    // The first one was mistyped; its minute must not end that of the second.
    vi.advanceTimersByTime(30_000);
    await store.requestReset('anna@example.com');
    vi.advanceTimersByTime(59_000);
    expect(store.waitingFor()).toBe('anna@example.com');
    vi.advanceTimersByTime(1_000);
    expect(store.waitingFor()).toBeNull();
  });

  // Only an address with an account can get this refusal.
  it('does not give away that an address has an account', async () => {
    repository.resendConfirmation.mockRejectedValue(new DataError('mail-just-sent', null));

    expect(await store.requestConfirmation('anna@example.com')).toBeNull();
    expect(store.sentTo()).toBe('anna@example.com');
    expect(store.waitingFor()).toBe('anna@example.com');
  });

  it('says why nothing was sent, and lets the user try again at once', async () => {
    repository.sendReset.mockRejectedValue(new DataError('network', null));

    expect(await store.requestReset('anna@example.com')).toBe(
      'Could not reach the server. Please try again.',
    );
    expect(store.sentTo()).toBeNull();
    expect(store.waitingFor()).toBeNull();
  });
});
