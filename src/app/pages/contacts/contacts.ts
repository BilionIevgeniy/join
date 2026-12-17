import { Component, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ContactService } from '@core/services/contact.service';
import { Contact, ContactMode, CreateContactDto } from '@core/models/contact.model';
import { ModalService } from '@shared/ui/modal/modal.service';
import { Avatar } from '@shared/ui/avatar/avatar';
import { Button } from '@shared/ui/button/button';
import { ContactModal } from '@app/components/contact/contact-modal/contact-modal';
import { AuthService } from '@core/services/auth.service';
import { canDeleteContact, canEditContact } from '@core/utils/contact.utils';

/** Contacts — page listing all contacts grouped alphabetically, with add/edit/delete via modal. */
@Component({
  selector: 'app-contacts',
  imports: [CommonModule, Avatar, Button],
  templateUrl: './contacts.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './contacts.scss',
})
export class Contacts {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private contactService = inject(ContactService);
  private modalService = inject(ModalService);
  private authService = inject(AuthService);

  // ─── STATE ────────────────────────────────────────────────
  selectedContact = signal<Contact | null>(null);

  // ─── COMPUTED ─────────────────────────────────────────────
  contacts = this.contactService.contacts;
  groupedContacts = this.contactService.groupedContacts;
  isLoading = this.contactService.isLoading;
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
    this.selectedContact.set(contact);
  }

  goBack(): void {
    this.selectedContact.set(null);
  }

  openEditModal(contact: Contact): void {
    this.openModal('edit', contact);
  }

  openAddModal(): void {
    this.openModal('add', null);
  }

  /** Deletes a contact without an account; the detail closes only when it worked. */
  async deleteContact(contact: Contact): Promise<void> {
    const isDeleted = await this.contactService.deleteContact(contact);
    if (isDeleted) this.selectedContact.set(null);
    this.modalService.close();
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
    this.modalService.open(ContactModal, {
      inputs: { mode, contact, canDelete: !!contact && canDeleteContact(contact) },
      syncInputs: { isLoading: this.isLoading },
      actions: {
        save: (data: CreateContactDto) => this.saveContact(mode, contact, data),
        delete: (contact: Contact) => this.deleteContact(contact),
        closed: () => this.modalService.close(),
      },
    });
  }

  private async saveContact(
    mode: ContactMode,
    contact: Contact | null,
    data: CreateContactDto,
  ): Promise<void> {
    if (mode === 'add') {
      await this.contactService.addContact(data);
    } else if (contact?.id) {
      await this.contactService.updateContact(contact.id, data);
    }
    this.modalService.close();
  }
}
