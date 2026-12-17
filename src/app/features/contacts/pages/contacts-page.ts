import { Component, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ContactService } from '../data-access/contact.service';
import { Contact, ContactMode, CreateContactDto } from '../domain/contact.model';
import { ModalService } from '@shared/ui/modal/modal.service';
import { Avatar } from '@shared/ui/avatar/avatar';
import { Button } from '@shared/ui/button/button';
import { ContactModal } from '../ui/contact-modal/contact-modal';
import { AuthService } from '@features/auth';
import { canDeleteContact, canEditContact } from '../domain/contact-permissions';

/** ContactsPage — page listing all contacts grouped alphabetically, with add/edit/delete via modal. */
@Component({
  selector: 'app-contacts-page',
  imports: [CommonModule, Avatar, Button],
  templateUrl: './contacts-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './contacts-page.scss',
})
export class ContactsPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactService = inject(ContactService);
  private modalService = inject(ModalService);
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
   * the list, and stays on another contact the user opened meanwhile.
   * @returns Whether the delete worked; a second click while one runs does nothing.
   */
  async deleteContact(contact: Contact): Promise<boolean> {
    if (this.isSaving()) return false;
    return this.contactService.deleteContact(contact);
  }

  /** The mobile FAB edits the selected contact when that is allowed, else adds a new one. */
  onFabClick(): void {
    const contact = this.selectedContact();
    if (contact && this.canEditSelected()) this.openEditModal(contact);
    else this.openAddModal();
  }

  /** Alphabet section headers present in the currently grouped contacts. */
  getLetters(): string[] {
    return Object.keys(this.groupedContacts()).sort();
  }

  getFullName(contact: Contact): string {
    return contact.last_name ? `${contact.first_name} ${contact.last_name}` : contact.first_name;
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private openModal(mode: ContactMode, contact: Contact | null): void {
    const modal = this.modalService.open(ContactModal, {
      inputs: { mode, contact, canDelete: !!contact && canDeleteContact(contact) },
      syncInputs: { isLoading: this.isSaving },
      actions: {
        // The dialog closes only when the request worked; after an error the input stays.
        save: async (data: CreateContactDto) => {
          const saved = await this.saveContact(mode, contact, data);
          const isGone = !!contact && !this.contactService.contactsById()[contact.id];
          if (saved || isGone) modal.close();
        },
        delete: async (contact: Contact) => {
          if (await this.deleteContact(contact)) modal.close();
        },
        closed: () => modal.close(),
      },
    });
  }

  /** @returns Whether the contact was saved; a second click while a save runs does nothing. */
  private async saveContact(
    mode: ContactMode,
    contact: Contact | null,
    data: CreateContactDto,
  ): Promise<boolean> {
    if (this.isSaving()) return false;
    const saved =
      mode === 'add'
        ? await this.contactService.addContact(data)
        : contact && (await this.contactService.updateContact(contact.id, data));
    return !!saved;
  }
}
