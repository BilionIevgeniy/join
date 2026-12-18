import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Contact, ContactDraft } from '../domain/contact.model';
import { CONTACT_REPOSITORY } from './contact.repository';
import { ContactService } from './contact.service';

const anna = { id: 'c1', firstName: 'Anna', lastName: 'Arendt' } as Contact;
const draft: ContactDraft = {
  firstName: 'Annabel',
  lastName: 'Arendt',
  email: 'anna@example.com',
  phone: '+49 1',
};

describe('ContactService', () => {
  const authUserId = signal<string | null>(null);
  const applyOwnContact = vi.fn();
  const toast = { success: vi.fn(), error: vi.fn() };
  const repository = { loadAll: vi.fn(), add: vi.fn(), update: vi.fn() };
  let service: ContactService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    authUserId.set('anna');
    repository.loadAll.mockResolvedValue([anna]);
    TestBed.configureTestingModule({
      providers: [
        { provide: CONTACT_REPOSITORY, useValue: repository },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { authUserId, applyOwnContact } },
      ],
    });
    service = TestBed.inject(ContactService);
  });

  // The service lives as long as the tab; its data must not outlive the user it was loaded for.
  describe('when the user changes', () => {
    it('shows the loaded contacts to the user who loaded them', async () => {
      await service.getAll();

      expect(service.contacts()).toHaveLength(1);
    });

    it('forgets the contacts on sign-out', async () => {
      await service.getAll();

      authUserId.set(null);

      expect(service.contacts()).toEqual([]);
    });

    it('drops an answer that arrives after the next user has signed in', async () => {
      const load = service.getAll();
      authUserId.set(null);
      authUserId.set('demo-visitor');
      await load;

      expect(service.contacts()).toEqual([]);
    });

    it.each([
      ['saved', () => Promise.resolve(anna)],
      ['refused', () => Promise.reject(new DataError('unknown', null))],
    ])('keeps a contact that is %s late away from the next user', async (_case, answer) => {
      repository.add.mockImplementation(answer);
      const save = service.addContact(draft);
      authUserId.set('demo-visitor');

      expect(await save).toBeNull();
      expect(service.contacts()).toEqual([]);
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  // A contact that someone else deleted must not leave the edit dialog failing for good.
  it('takes a contact that is gone off the list and says so', async () => {
    await service.getAll();
    repository.update.mockRejectedValue(new DataError('gone', null));

    expect(await service.updateContact('c1', draft)).toBeNull();
    expect(service.contacts()).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith('This contact no longer exists.');
  });

  it('hands a saved contact to auth, so the header shows the new name', async () => {
    await service.getAll();
    repository.update.mockResolvedValue({ ...anna, firstName: 'Annabel' });

    await service.updateContact('c1', draft);

    expect(applyOwnContact).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1', first_name: 'Annabel' }),
    );
  });
});
