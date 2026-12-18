import { Component, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { ContactService } from '../data-access/contact.service';
import { Contact, ContactMode, ContactDraft } from '../domain/contact.model';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Avatar } from '@shared/ui/avatar/avatar';
import { Button } from '@shared/ui/button/button';
import { ContactModal } from '../ui/contact-modal/contact-modal';
import { AuthService } from '@features/auth';
import { canDeleteContact, canEditContact } from '../domain/contact-permissions';

/** ContactsPage — page listing all contacts grouped alphabetically, with add/edit/delete via modal. */
@Component({
  selector: 'app-contacts-page',
  imports: [Avatar, Button],
  templateUrl: './contacts-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './contacts-page.scss',
})
export class ContactsPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactService = inject(ContactService);
  private modalService = inject(ModalService);
  private toast = inject(ToastService);
  private authService = inject(AuthService);

  // ─── STATE ────────────────────────────────────────────────
  /** The id, not a copy: the detail shows the contact as it is after an edit or a delete. */
  private selectedId = signal<string | null>(null);

  // ─── COMPUTED ─────────────────────────────────────────────
  contacts = this.contactService.contacts;
  groupedContacts = this.contactService.groupedContacts;
  isSaving = this.contactService.isSaving;
  selectedContact = computed(
    () => this.contacts().find((contact) => contact.id === this.selectedId()) ?? null,
  );
  /** Edit and Delete only where the database allows them (RLS stays the guard). */
  canEditSelected = computed(() => {
    const contact = this.selectedContact();
    return (
      !!contact &&
      canEditContact(contact, this.authService.authUserId(), this.authService.isGuest())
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
   * @param whenDeleted - Runs before the message, so a dialog is gone when it shows.
   */
  async deleteContact(
    contact: Contact,
    whenDeleted: () => Promise<void> = () => Promise.resolve(),
  ): Promise<void> {
    if (this.isSaving() || !(await this.contactService.deleteContact(contact))) return;
    await whenDeleted();
    this.toast.success('Contact deleted successfully.');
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
          const isGone = !!contact && !this.contactService.contactsById()[contact.id];
          if (!saved && !isGone) return;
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

  /** @returns Whether the contact was saved; a second click while a save runs does nothing. */
  private async saveContact(
    mode: ContactMode,
    contact: Contact | null,
    data: ContactDraft,
  ): Promise<boolean> {
    if (this.isSaving()) return false;
    const saved =
      mode === 'add'
        ? await this.contactService.addContact(data)
        : contact && (await this.contactService.updateContact(contact.id, data));
    return !!saved;
  }
}
