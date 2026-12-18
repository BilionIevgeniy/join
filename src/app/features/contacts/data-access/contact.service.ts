import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { AuthService } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Contact, ContactDraft } from '../domain/contact.model';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { withLoading } from '@shared/util/with-loading';
import { saveErrorMessage } from '../domain/save-error-message';
import { groupContacts } from '../domain/group-contacts';
import { toMapById } from '@shared/util/to-map-by-id';
import { CONTACT_REPOSITORY } from './contact.repository';

const CONTACT_GONE_MESSAGE = 'This contact no longer exists.';

/** The contacts of the signed-in user: their state, and the messages after a change. */
@Injectable({ providedIn: 'root' })
export class ContactService {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private repository = inject(CONTACT_REPOSITORY);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);

  // ─── STATE ────────────────────────────────────────────────
  /**
   * Keyed by the signed-in user: a sign-out or another user empties it by itself, so a demo
   * session in the same tab never shows the previous user's contacts (architecture rule 3a).
   */
  private contactsMap = linkedSignal<string | null, Record<string, Contact>>({
    source: this.authService.authUserId,
    computation: () => ({}),
  });
  /**
   * Contacts deleted in this tab, keyed by the user like the list. Tasks keep a copy of their
   * assignees; with this they drop a deleted one at once, without reloading the board.
   */
  private deletedIds = linkedSignal<string | null, ReadonlySet<string>>({
    source: this.authService.authUserId,
    computation: () => new Set(),
  });
  /** True while the contacts load; MainLayout shows its loader instead of the page. */
  isLoading = signal(false);
  /** True while a contact is created, changed or deleted; the page and its form stay. */
  isSaving = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  contacts = computed(() => Object.values(this.contactsMap()));
  /** The loaded contacts by id. */
  contactsById = this.contactsMap.asReadonly();
  deletedContactIds = this.deletedIds.asReadonly();
  groupedContacts = computed(() => groupContacts(this.contacts()));

  // ─── CRUD ──────────────────────────────────────────────────────

  /** Loads all contacts from Supabase into local state. */
  async getAll(): Promise<void> {
    const userId = this.authService.authUserId();
    await withLoading(this.isLoading, async () => {
      try {
        const contacts = await this.repository.loadAll();
        if (!this.isCurrentUser(userId)) return;
        this.contactsMap.set(toMapById(contacts));
      } catch (err) {
        this.reportFailure(userId, 'getAll contacts', err, 'Failed to load contacts.');
      }
    });
  }

  async addContact(draft: ContactDraft): Promise<Contact | null> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const saved = await this.repository.add(draft);
        return this.showSaved(userId, saved, 'Contact added successfully.');
      } catch (err) {
        const message = saveErrorMessage(err, 'Failed to add contact.');
        this.reportFailure(userId, 'addContact', err, message);
        return null;
      }
    });
  }

  /** Updates an existing contact; says so and returns `null` when it has left the list. */
  async updateContact(id: string, draft: ContactDraft): Promise<Contact | null> {
    if (!this.contactsMap()[id]) {
      this.toastService.error(CONTACT_GONE_MESSAGE);
      return null;
    }
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const saved = await this.repository.update(id, draft);
        return this.showSaved(userId, saved, 'Contact updated successfully.');
      } catch (err) {
        // The page offers Edit only where the update policy allows it, so a contact that is
        // gone was deleted by someone else, not refused.
        if (err instanceof DataError && err.code === 'gone' && this.isCurrentUser(userId)) {
          this.removeOne(id);
          this.toastService.error(CONTACT_GONE_MESSAGE);
          return null;
        }
        this.reportFailure(userId, 'updateContact', err, 'Failed to update contact.');
        return null;
      }
    });
  }

  /**
   * Deletes a contact that has no account. A contact with an account is never deleted here:
   * the database refuses it, and deleting one's own account is feature 9
   * (context/features/plan/9.auth-and-account-settings.md).
   * @returns Whether the delete succeeded — errors are already reported via {@link ToastService}.
   */
  async deleteContact(contact: Contact): Promise<boolean> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        await this.repository.delete(contact.id);
        if (!this.isCurrentUser(userId)) return false;

        this.removeOne(contact.id);
        this.deletedIds.update((ids) => new Set(ids).add(contact.id));
        this.toastService.success('Contact deleted successfully.');
        return true;
      } catch (err) {
        this.reportFailure(userId, 'deleteContact', err, 'Failed to delete contact.');
        return false;
      }
    });
  }

  // ─── PRIVATE ───────────────────────────────────────────────────

  /**
   * Shows a saved contact in the list, and in the header when it is the user's own.
   * @returns The contact, or `null` when the user has changed meanwhile.
   */
  private showSaved(userId: string | null, contact: Contact, message: string): Contact | null {
    if (!this.isCurrentUser(userId)) return null;
    this.setOne(contact);
    const { id, firstName, lastName, color, initials } = contact;
    this.authService.applyOwnContact({
      id,
      first_name: firstName,
      last_name: lastName,
      color,
      initials,
    });
    this.toastService.success(message);
    return contact;
  }

  /** Whether the user who started a request is still signed in; a late answer is dropped. */
  private isCurrentUser(userId: string | null): boolean {
    return this.authService.authUserId() === userId;
  }

  /** Reports a failed request to the user who started it, and to nobody else. */
  private reportFailure(
    userId: string | null,
    operation: string,
    err: unknown,
    userMessage: string,
  ): void {
    if (this.isCurrentUser(userId)) logAndNotify(this.toastService, operation, err, userMessage);
  }

  private setOne(contact: Contact): void {
    this.contactsMap.update((map) => ({ ...map, [contact.id]: contact }));
  }

  private removeOne(id: string): void {
    this.contactsMap.update((map) => {
      const next = { ...map };
      delete next[id];
      return next;
    });
  }
}
