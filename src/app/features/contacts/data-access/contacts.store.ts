import { inject, linkedSignal } from '@angular/core';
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
import { DataError } from '@shared/util/data-error';
import { Contact, ContactDraft } from '../domain/contact.model';
import { groupContacts } from '../domain/group-contacts';
import { saveErrorMessage } from '../domain/save-error-message';
import { CONTACT_REPOSITORY } from './contact.repository';

const CONTACT_GONE_MESSAGE = 'This contact no longer exists.';

/**
 * The contacts of the signed-in user. A method shows its error and returns its result; the page
 * shows the success once its dialog has closed.
 */
export const ContactsStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({ _repository: inject(CONTACT_REPOSITORY) })),
  withUserWrites(),
  withFeature(({ _repository, _auth, _report }) =>
    withLinkedEntities({
      key: _auth.currentUserId,
      load: (signal) => _repository.loadAll(signal),
      toEntities: (contacts: Contact[]) => contacts,
      onLoadError: (err) => _report('load contacts', err, 'Failed to load contacts.'),
    }),
  ),
  withLinkedState(({ _auth }) => ({
    /**
     * Contacts deleted in this tab, or found deleted by someone else. Tasks keep a copy of their assignees; with this they drop a
     * deleted one at once, without reloading the board.
     */
    deletedIds: linkedSignal<string | null, readonly string[]>({
      source: _auth.currentUserId,
      computation: () => [],
    }),
  })),
  withComputed(({ entities }) => ({ groups: () => groupContacts(entities()) })),
  withMethods((store) => ({
    /** The header shows the user's own contact, so auth hears of every saved one. */
    _showSaved(contact: Contact): void {
      patchState(store, setEntity(contact));
      store._auth.applyOwnContact(contact);
    },
    /** Takes a deleted contact off the list, and through `deletedIds` off its tasks. */
    _drop(id: string): void {
      patchState(store, removeEntity(id), ({ deletedIds }) => ({
        deletedIds: [...deletedIds, id],
      }));
    },
  })),
  withMethods((store) => ({
    async add(draft: ContactDraft): Promise<Contact | null> {
      return store._save({
        write: () => store._repository.add(draft),
        onSaved: store._showSaved,
        onError: (err) =>
          store._report('add contact', err, saveErrorMessage(err, 'Failed to add contact.')),
      });
    },

    /** Says so and returns `null` when someone else has deleted the contact. */
    async update(id: string, draft: ContactDraft): Promise<Contact | null> {
      if (!store.entityMap()[id]) {
        store._toast.error(CONTACT_GONE_MESSAGE);
        return null;
      }
      return store._save({
        write: () => store._repository.update(id, draft),
        onSaved: store._showSaved,
        // The page offers Edit only where the update policy allows it, so a contact that is
        // gone was deleted by someone else, not refused.
        onError: (err) => {
          if (err instanceof DataError && err.code === 'gone') {
            store._drop(id);
            store._toast.error(CONTACT_GONE_MESSAGE);
          } else store._report('update contact', err, 'Failed to update contact.');
        },
      });
    },
  })),
  withMethods((store) => ({
    /**
     * Deletes a contact that has no account. The database refuses any other; deleting one's
     * own account is feature 9 (context/features/plan/9.auth-and-account-settings.md).
     * @returns Whether the contact is deleted.
     */
    async delete(id: string): Promise<boolean> {
      const deletedId = await store._save({
        write: () => store._repository.delete(id).then(() => id),
        onSaved: () => store._drop(id),
        onError: (err) => store._report('delete contact', err, 'Failed to delete contact.'),
      });
      return deletedId !== null;
    },
  })),
);
