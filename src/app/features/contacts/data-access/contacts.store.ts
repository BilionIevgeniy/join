import { computed, inject, linkedSignal } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withFeature,
  withLinkedState,
  withMethods,
  withProps,
} from '@ngrx/signals';
import { removeEntity, setEntity } from '@ngrx/signals/entities';
import { withLinkedEntities } from '@core/state/with-linked-entities';
import { withUserWrites } from '@features/auth';
import { WorkspacesStore } from '@features/workspaces';
import { DataError } from '@shared/util/data-error';
import { Contact, ContactDraft } from '../domain/contact.model';
import { groupContacts } from '../domain/group-contacts';
import { saveErrorMessage } from '../domain/save-error-message';
import { CONTACT_REPOSITORY } from './contact.repository';

const CONTACT_GONE_MESSAGE = 'This contact no longer exists.';
const CONTACT_JOINED_MESSAGE =
  'This contact is a member of the workspace now and edits their details themselves.';

/**
 * The contacts of the current workspace. A method shows its error and returns its result; the page
 * shows the success once its dialog has closed.
 */
export const ContactsStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(CONTACT_REPOSITORY),
    _workspaces: inject(WorkspacesStore),
  })),
  withUserWrites(() => inject(WorkspacesStore).contextKey),
  withFeature(({ _repository, _workspaces, _report }) =>
    withLinkedEntities({
      key: _workspaces.contextKey,
      load: async (signal) => {
        const removed = _workspaces.removedUserIds();
        const contacts = await _repository.loadAll(_workspaces.requireCurrentId(), signal);
        _workspaces.forgetRemovedUsers(removed);
        return contacts;
      },
      toEntities: (contacts: Contact[]) => contacts,
      onLoadError: (err) => _report('load contacts', err, 'Failed to load contacts.'),
    }),
  ),
  withLinkedState(({ _workspaces }) => ({
    /** Contacts deleted in this tab, or found deleted by someone else. */
    _deletedIds: linkedSignal<string | null, readonly string[]>({
      source: _workspaces.contextKey,
      computation: () => [],
    }),
  })),
  withComputed(({ entities, _workspaces }) => {
    const isRemoved = ({ authUserId }: Contact) =>
      authUserId !== null && _workspaces.removedUserIds().includes(authUserId);
    return {
      /** The contacts to show: without members who have just been removed. */
      contacts: computed(() => entities().filter((contact) => !isRemoved(contact))),
      _removedIds: computed(() =>
        entities()
          .filter(isRemoved)
          .map(({ id }) => id),
      ),
    };
  }),
  withComputed(({ contacts, _deletedIds, _removedIds }) => ({
    groups: () => groupContacts(contacts()),
    /**
     * Contacts that are gone since the load. Tasks keep a copy of their assignees; with this they
     * drop one at once, without reloading the board.
     */
    deletedIds: computed(() => [..._deletedIds(), ..._removedIds()]),
  })),
  withMethods((store) => ({
    /** The header shows the user's own contact, so auth hears of every saved one. */
    _showSaved(contact: Contact): void {
      patchState(store, setEntity(contact));
      store._auth.applyOwnContact(contact);
    },
    /** Takes a deleted contact off the list, and through `deletedIds` off its tasks. */
    _drop(id: string): void {
      patchState(store, removeEntity(id), ({ _deletedIds }) => ({
        _deletedIds: [..._deletedIds, id],
      }));
    },
  })),
  withMethods((store) => ({
    /**
     * The database refused to change a contact without saying why. Either it is gone, or the
     * person has accepted an invitation meanwhile: then it is theirs, and stays on its tasks.
     */
    async _resolveGone(id: string): Promise<void> {
      await store._writeAsUser({
        write: () => store._repository.find(id),
        onSaved: (contact) => {
          if (contact) patchState(store, setEntity(contact));
          else store._drop(id);
          store._toast.error(contact ? CONTACT_JOINED_MESSAGE : CONTACT_GONE_MESSAGE);
        },
        onError: (err) => store._report('find contact', err, 'Failed to save the contact.'),
      });
    },
  })),
  withMethods((store) => ({
    async add(draft: ContactDraft): Promise<Contact | null> {
      const workspaceId = store._workspaces.requireCurrentId();
      return store._save({
        write: () => store._repository.add(workspaceId, draft),
        onSaved: store._showSaved,
        onError: (err) =>
          store._report('add contact', err, saveErrorMessage(err, 'Failed to add contact.')),
      });
    },

    /** Says so and returns `null` when the contact is gone or has become a member's own. */
    async update(id: string, draft: ContactDraft): Promise<Contact | null> {
      if (!store.entityMap()[id]) {
        store._toast.error(CONTACT_GONE_MESSAGE);
        return null;
      }
      let isRefused = false;
      const saved = await store._save({
        write: () => store._repository.update(id, draft),
        onSaved: store._showSaved,
        onError: (err) => {
          isRefused = err instanceof DataError && err.code === 'gone';
          if (isRefused) return;
          const message = saveErrorMessage(err, 'Failed to update contact.');
          store._report('update contact', err, message);
        },
      });
      if (isRefused) await store._resolveGone(id);
      return saved;
    },
  })),
  withMethods((store) => ({
    /**
     * Deletes a contact that has no account. The database refuses any other; deleting one's
     * own account is feature 9 (context/features/plan/9.auth-and-account-settings.md).
     * @returns Whether the contact is deleted.
     */
    async delete(id: string): Promise<boolean> {
      let isRefused = false;
      const deletedId = await store._save({
        write: () => store._repository.delete(id).then(() => id),
        onSaved: () => store._drop(id),
        onError: (err) => {
          isRefused = err instanceof DataError && err.code === 'gone';
          if (!isRefused) store._report('delete contact', err, 'Failed to delete contact.');
        },
      });
      if (isRefused) await store._resolveGone(id);
      return deletedId !== null;
    },
  })),
);
