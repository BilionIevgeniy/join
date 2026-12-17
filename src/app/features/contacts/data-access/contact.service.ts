/**
 * ContactService — CRUD over Supabase `contacts` table.
 *
 * Supabase query-builder cheatsheet (used in this file):
 *
 *  .from('table')           — select the target table
 *  .select('*')             — SELECT all columns
 *  .insert(payload)         — INSERT a single row or array of rows
 *  .update(patch)           — UPDATE; always chain .eq() to avoid full-table update
 *  .delete()                — DELETE; always chain .eq() to avoid full-table delete
 *  .eq('col', value)        — WHERE col = value
 *  .select() after mutation — returns persisted rows
 *  .single()                — unwraps [{...}] → {...}
 */
import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { SUPABASE } from '@core/supabase/supabase-client';
import { AuthService } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Contact, CreateContactDto, UpdateContactDto } from '../domain/contact.model';
import { generateAvatarColor, generateInitials } from '../domain/contact-avatar';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { withLoading } from '@shared/util/with-loading';
import { saveErrorMessage } from '../domain/save-error-message';
import { groupLetter } from '../domain/group-letter';
import { toMapById } from '@shared/util/to-map-by-id';
import { fetchAllPages, PAGE_SIZE } from '@shared/util/fetch-all-pages';

const CONTACT_GONE_MESSAGE = 'This contact no longer exists.';

@Injectable({ providedIn: 'root' })
export class ContactService {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private supabase = inject(SUPABASE);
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
  sortedContacts = computed(() =>
    [...this.contacts()].sort((a, b) => a.first_name.localeCompare(b.first_name)),
  );
  groupedContacts = computed(() => {
    const groups: Record<string, Contact[]> = {};
    this.sortedContacts().forEach((contact) => {
      const letter = groupLetter(contact.first_name);
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(contact);
    });
    return groups;
  });

  // ─── CRUD ──────────────────────────────────────────────────────

  /** Loads all contacts from Supabase into local state. */
  async getAll(): Promise<void> {
    const userId = this.authService.authUserId();
    await withLoading(this.isLoading, async () => {
      try {
        const rows = await fetchAllPages(
          (afterId) => {
            const query = this.supabase.from('contacts').select('*');
            return (afterId ? query.gt('id', afterId) : query).order('id').limit(PAGE_SIZE);
          },
          () => this.isCurrentUser(userId),
        );
        if (!this.isCurrentUser(userId)) return;
        this.contactsMap.set(toMapById(rows));
      } catch (err) {
        this.reportFailure(userId, 'getAll contacts', err, 'Failed to load contacts.');
      }
    });
  }

  /** Creates a contact, deriving its initials/avatar color from the provided names. */
  async addContact(dto: CreateContactDto): Promise<Contact | null> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const query = this.supabase
          .from('contacts')
          .insert(this.buildCreatePayload(dto))
          .select()
          .single();
        return await this.persistAndNotify(userId, query, 'Contact added successfully.');
      } catch (err) {
        const message = saveErrorMessage(err, 'Failed to add contact.');
        this.reportFailure(userId, 'addContact', err, message);
        return null;
      }
    });
  }

  /** Updates an existing contact; says so and returns `null` when it has left the list. */
  async updateContact(id: string, dto: UpdateContactDto): Promise<Contact | null> {
    if (!this.contactsMap()[id]) {
      this.toastService.error(CONTACT_GONE_MESSAGE);
      return null;
    }
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const query = this.supabase
          .from('contacts')
          .update(this.buildUpdatePatch(dto))
          .eq('id', id)
          .select()
          .single();
        return await this.persistAndNotify(userId, query, 'Contact updated successfully.');
      } catch (err) {
        // No row changed (PostgREST PGRST116 for `.single()`): someone else deleted the contact.
        // The page offers Edit only where the update policy allows it, so it is not a refusal.
        if ((err as { code?: unknown } | null)?.code === 'PGRST116' && this.isCurrentUser(userId)) {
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
        const { data, error } = await this.supabase
          .from('contacts')
          .delete()
          .eq('id', contact.id)
          .select('id');
        if (error) throw error;
        if (data.length === 0) throw new Error('The contact was not deleted');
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
   * Awaits an insert/update query, updates local state, and shows a success toast.
   * Shared by {@link addContact} and {@link updateContact}, which only differ in
   * how the query itself is built.
   * @returns The saved contact, or `null` when the user has changed meanwhile.
   */
  private async persistAndNotify(
    userId: string | null,
    query: PromiseLike<{ data: Contact | null; error: unknown }>,
    successMessage: string,
  ): Promise<Contact | null> {
    const { data, error } = await query;
    if (error || !data) throw error ?? new Error('No data returned');
    if (!this.isCurrentUser(userId)) return null;
    this.setOne(data);
    this.authService.applyOwnContact(data);
    this.toastService.success(successMessage);
    return data;
  }

  /** Builds the insert payload for a new contact, deriving initials and avatar color. */
  private buildCreatePayload(dto: CreateContactDto): CreateContactDto & {
    initials: string;
    color: string;
  } {
    return {
      ...dto,
      initials: generateInitials(dto.first_name, dto.last_name),
      color: generateAvatarColor(dto.first_name),
    };
  }

  /** Builds an update patch, recalculating initials only when both name fields are provided. */
  private buildUpdatePatch(dto: UpdateContactDto): UpdateContactDto & { initials?: string } {
    return {
      ...dto,
      ...(dto.first_name &&
        dto.last_name && {
          initials: generateInitials(dto.first_name, dto.last_name),
        }),
    };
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
