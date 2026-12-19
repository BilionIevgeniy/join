import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { WorkspacesStore } from '@features/workspaces';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Contact, ContactDraft } from '../domain/contact.model';
import { CONTACT_REPOSITORY } from './contact.repository';
import { ContactsStore } from './contacts.store';

const anna = { id: 'c1', firstName: 'Anna', lastName: 'Arendt', authUserId: null } as Contact;
const draft: ContactDraft = {
  firstName: 'Annabel',
  lastName: 'Arendt',
  email: 'anna@example.com',
  phone: '+49 1',
};

describe('ContactsStore', () => {
  /** Whose data of which workspace; it changes with the user and with a switch alike. */
  const contextKey = signal<string | null>(null);
  const applyOwnContact = vi.fn();
  const toast = { error: vi.fn() };
  const removedUserIds = signal<string[]>([]);
  const forgetRemovedUsers = vi.fn();
  const repository = {
    loadAll: vi.fn(),
    find: vi.fn(),
    add: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  let store: InstanceType<typeof ContactsStore>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    contextKey.set('anna');
    removedUserIds.set([]);
    repository.loadAll.mockResolvedValue([anna]);
    TestBed.configureTestingModule({
      providers: [
        { provide: CONTACT_REPOSITORY, useValue: repository },
        { provide: ToastService, useValue: toast },
        { provide: AuthStore, useValue: { currentUserId: () => 'u1', applyOwnContact } },
        {
          provide: WorkspacesStore,
          useValue: {
            contextKey,
            requireCurrentId: () => 'w1',
            removedUserIds,
            forgetRemovedUsers,
          },
        },
      ],
    });
    store = TestBed.inject(ContactsStore);
  });

  /** Lets the resource start its load and take the answer. */
  async function loaded(): Promise<void> {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }

  // The store lives as long as the tab; its data must not outlive the user it was loaded for.
  describe('when the user or the workspace changes', () => {
    it('shows the loaded contacts to the user who loaded them', async () => {
      await loaded();

      expect(store.entities()).toHaveLength(1);
    });

    it('forgets the contacts on sign-out', async () => {
      await loaded();

      contextKey.set(null);

      expect(store.entities()).toEqual([]);
    });

    it('drops an answer that arrives after the next user has signed in', async () => {
      TestBed.tick();
      repository.loadAll.mockResolvedValue([]);
      contextKey.set(null);
      contextKey.set('demo-visitor');
      await loaded();

      expect(store.entities()).toEqual([]);
    });

    it.each([
      ['saved', () => Promise.resolve(anna)],
      ['refused', () => Promise.reject(new DataError('unknown', null))],
    ])('keeps a contact that is %s late away from the next user', async (_case, answer) => {
      repository.add.mockImplementation(answer);
      repository.loadAll.mockResolvedValue([]);
      const save = store.add(draft);
      contextKey.set('demo-visitor');

      expect(await save).toBeNull();
      expect(store.entities()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  // A contact that someone else deleted must not leave the edit dialog failing for good.
  it('takes a contact that is gone off the list and says so', async () => {
    await loaded();
    repository.update.mockRejectedValue(new DataError('gone', null));
    repository.find.mockResolvedValue(null);

    expect(await store.update('c1', draft)).toBeNull();
    expect(store.entities()).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith('This contact no longer exists.');
    // Its tasks drop it too: the task form could not show it, and every save would be refused.
    expect(store.deletedIds()).toEqual(['c1']);
  });

  // The owner had added them by hand; since they accepted the invitation, it is their contact.
  it.each([
    ['edit', (store: InstanceType<typeof ContactsStore>) => store.update('c1', draft)],
    ['delete', (store: InstanceType<typeof ContactsStore>) => store.delete('c1')],
  ])('keeps a contact that has become a member when one tries to %s it', async (_case, change) => {
    await loaded();
    const joined = { ...anna, authUserId: 'u-anna' };
    repository.update.mockRejectedValue(new DataError('gone', null));
    repository.delete.mockRejectedValue(new DataError('gone', null));
    repository.find.mockResolvedValue(joined);

    expect(await change(store)).toBeFalsy();
    expect(store.entities()).toEqual([joined]);
    expect(store.deletedIds()).toEqual([]);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(
      'This contact is a member of the workspace now and edits their details themselves.',
    );
  });

  it('hides a member the owner has removed, and takes them off the tasks', async () => {
    repository.loadAll.mockResolvedValue([anna, { ...anna, id: 'c2', authUserId: 'u-ben' }]);
    await loaded();
    removedUserIds.set(['u-ben']);

    expect(store.contacts().map(({ id }) => id)).toEqual(['c1']);
    expect(store.deletedIds()).toEqual(['c2']);

    // The next load tells who is there, also when they have come back.
    store.reload();
    await loaded();
    expect(forgetRemovedUsers).toHaveBeenLastCalledWith(['u-ben']);
  });

  it('hands a saved contact to auth, so the header shows the new name', async () => {
    await loaded();
    repository.update.mockResolvedValue({ ...anna, firstName: 'Annabel' });

    await store.update('c1', draft);

    expect(applyOwnContact).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1', firstName: 'Annabel' }),
    );
  });

  it('remembers a deleted contact, so the tasks drop it as an assignee', async () => {
    await loaded();
    repository.delete.mockResolvedValue(undefined);

    expect(await store.delete('c1')).toBe(true);
    expect(store.entities()).toEqual([]);
    expect(store.deletedIds()).toEqual(['c1']);
  });

  it('keeps a contact that could not be deleted', async () => {
    await loaded();
    repository.delete.mockRejectedValue(new DataError('unknown', null));

    expect(await store.delete('c1')).toBe(false);
    expect(store.entities()).toHaveLength(1);
    expect(toast.error).toHaveBeenCalledWith('Failed to delete contact.');
  });

  it('stays empty and says so when the contacts cannot be loaded', async () => {
    repository.loadAll.mockRejectedValue(new DataError('unknown', null));
    await loaded();

    expect(store.groups()).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith('Failed to load contacts.');
  });
});
