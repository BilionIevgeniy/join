import { Component, computed, inject, signal } from '@angular/core';
import { ContactsStore } from '../data-access/contacts.store';
import { Contact, ContactMode, ContactDraft } from '../domain/contact.model';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Avatar } from '@shared/ui/avatar/avatar';
import { Button } from '@shared/ui/button/button';
import { ContactModal } from '../ui/contact-modal/contact-modal';
import { AuthStore } from '@features/auth';
import { mailto } from '@shared/util/mailto';
import { canDeleteContact, canEditContact } from '../domain/contact-permissions';

/** ContactsPage — page listing all contacts grouped alphabetically, with add/edit/delete via modal. */
@Component({
  selector: 'app-contacts-page',
  imports: [Avatar, Button],
  templateUrl: './contacts-page.html',
  styleUrl: './contacts-page.scss',
})
export class ContactsPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactsStore = inject(ContactsStore);
  private modalService = inject(ModalService);
  private toast = inject(ToastService);
  private authStore = inject(AuthStore);

  // ─── STATE ────────────────────────────────────────────────
  /** The id, not a copy: the detail shows the contact as it is after an edit or a delete. */
  private selectedId = signal<string | null>(null);

  // ─── COMPUTED ─────────────────────────────────────────────
  contacts = this.contactsStore.contacts;
  groupedContacts = this.contactsStore.groups;
  isSaving = this.contactsStore.isSaving;
  selectedContact = computed(
    () => this.contacts().find((contact) => contact.id === this.selectedId()) ?? null,
  );
  selectedMailto = computed(() => mailto(this.selectedContact()?.email ?? ''));
  /** Edit and Delete only where the database allows them (RLS stays the guard). */
  canEditSelected = computed(() => {
    const contact = this.selectedContact();
    return (
      !!contact && canEditContact(contact, this.authStore.currentUserId(), this.authStore.isGuest())
    );
  });
  canDeleteSelected = computed(() => {
    const contact = this.selectedContact();
    return !!contact && canDeleteContact(contact);
  });

  // ─── PUBLIC API ───────────────────────────────────────────

  selectContact(contact: Contact): void {
    this.selectedId.set(contact.id);
  }

  goBack(): void {
    this.selectedId.set(null);
  }

  openEditModal(contact: Contact): void {
    this.openModal('edit', contact);
  }

  openAddModal(): void {
    this.openModal('add', null);
  }

  /**
   * Deletes a contact without an account. The detail closes by itself when the contact leaves
   * the list, and stays on another contact the user opened meanwhile. A second click while one
   * runs does nothing.
   * @param whenDeleted - Runs once the contact is out of reach, and before the message, so a
   * dialog is gone when it shows.
   */
  async deleteContact(
    contact: Contact,
    whenDeleted: () => Promise<void> = () => Promise.resolve(),
  ): Promise<void> {
    if (this.isSaving()) return;
    const isDeleted = await this.contactsStore.delete(contact.id);
    if (isDeleted || this.isOutOfReach(contact)) await whenDeleted();
    if (isDeleted) this.toast.success('Contact deleted successfully.');
  }

  /** The mobile FAB edits the selected contact when that is allowed, else adds a new one. */
  onFabClick(): void {
    const contact = this.selectedContact();
    if (contact && this.canEditSelected()) this.openEditModal(contact);
    else this.openAddModal();
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private openModal(mode: ContactMode, contact: Contact | null): void {
    const modal = this.modalService.open(ContactModal, {
      inputs: { mode, contact, canDelete: !!contact && canDeleteContact(contact) },
      syncInputs: { isLoading: this.isSaving },
      actions: {
        // The dialog closes only when the request worked; after an error the input stays.
        save: async (data: ContactDraft) => {
          const saved = await this.saveContact(mode, contact, data);
          if (!saved && !(contact && this.isOutOfReach(contact))) return;
          await modal.close();
          if (saved) {
            this.toast.success(`Contact ${contact ? 'updated' : 'added'} successfully.`);
          }
        },
        delete: (contact: Contact) => this.deleteContact(contact, () => modal.close()),
        closed: () => modal.close(),
      },
    });
  }

  /** Deleted, or turned into the contact of a member: a dialog about it has to go. */
  private isOutOfReach({ id, authUserId }: Contact): boolean {
    return this.contactsStore.entityMap()[id]?.authUserId !== authUserId;
  }

  /** @returns Whether the contact was saved; a second click while a save runs does nothing. */
  private async saveContact(
    mode: ContactMode,
    contact: Contact | null,
    data: ContactDraft,
  ): Promise<boolean> {
    if (this.isSaving()) return false;
    const saved =
      mode === 'add'
        ? await this.contactsStore.add(data)
        : contact && (await this.contactsStore.update(contact.id, data));
    return !!saved;
  }
}
