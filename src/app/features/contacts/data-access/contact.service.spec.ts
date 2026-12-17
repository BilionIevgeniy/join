import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPABASE } from '@core/supabase/supabase-client';
import { AuthService } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { ContactService } from './contact.service';

/** A select as the paged load calls it: `rows` is the first page, the page after it is empty. */
function pagedSelect(firstPage: () => PromiseLike<unknown>) {
  const empty = () => Promise.resolve({ data: [], error: null });
  return () => ({
    order: () => ({ limit: firstPage }),
    gt: () => ({ order: () => ({ limit: empty }) }),
  });
}

// The service lives as long as the tab; its data must not outlive the user it was loaded for.
describe('ContactService when the user changes', () => {
  const authUserId = signal<string | null>(null);
  let answer: (rows: object[]) => void;
  let service: ContactService;
  let finishInsert: (result: object) => void;
  const insert = () => ({
    select: () => ({ single: () => new Promise((resolve) => (finishInsert = resolve)) }),
  });
  const toast = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    authUserId.set('anna');
    const select = vi.fn(
      () =>
        new Promise((resolve) => {
          answer = (rows) => resolve({ data: rows, error: null });
        }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE, useValue: { from: () => ({ select: pagedSelect(select), insert }) } },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { authUserId, applyOwnContact: vi.fn() } },
      ],
    });
    service = TestBed.inject(ContactService);
  });

  it('shows the loaded contacts to the user who loaded them', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna' }]);
    await load;

    expect(service.contacts()).toHaveLength(1);
  });

  it('forgets the contacts on sign-out', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna' }]);
    await load;

    authUserId.set(null);

    expect(service.contacts()).toEqual([]);
  });

  it('drops an answer that arrives after the next user has signed in', async () => {
    const load = service.getAll();
    authUserId.set(null);
    authUserId.set('demo-visitor');
    answer([{ id: 'of-anna' }]);
    await load;

    expect(service.contacts()).toEqual([]);
  });

  it.each([
    ['saved', { data: { id: 'of-anna' }, error: null }],
    ['refused', { data: null, error: new Error('refused') }],
  ])('keeps a contact that is %s late away from the next user', async (_case, result) => {
    const save = service.addContact({
      first_name: 'Emil',
      last_name: 'Erle',
      email: 'emil@example.com',
      phone: null,
    });
    authUserId.set('demo-visitor');
    finishInsert(result);

    expect(await save).toBeNull();
    expect(service.contacts()).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

// A contact that someone else deleted must not leave the edit dialog failing for good.
describe('ContactService editing a contact that is gone', () => {
  const toast = { success: vi.fn(), error: vi.fn() };
  let service: ContactService;

  beforeEach(async () => {
    vi.clearAllMocks();
    const noRow = { data: null, error: { code: 'PGRST116', message: '0 rows' } };
    const from = () => ({
      select: pagedSelect(() =>
        Promise.resolve({ data: [{ id: 'c1', first_name: 'Ida' }], error: null }),
      ),
      update: () => ({ eq: () => ({ select: () => ({ single: () => Promise.resolve(noRow) }) }) }),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE, useValue: { from } },
        { provide: ToastService, useValue: toast },
        {
          provide: AuthService,
          useValue: { authUserId: signal('anna'), applyOwnContact: vi.fn() },
        },
      ],
    });
    service = TestBed.inject(ContactService);
    await service.getAll();
  });

  it('takes it off the list and says so', async () => {
    expect(await service.updateContact('c1', { phone: '+49 1' })).toBeNull();
    expect(service.contacts()).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith('This contact no longer exists.');
  });
});

describe('ContactService saving the own contact', () => {
  it('hands the saved contact to auth, so the header shows the new name', async () => {
    const saved = { id: 'c1', first_name: 'Annabel', auth_user_id: 'anna' };
    const applyOwnContact = vi.fn();
    const from = () => ({
      select: pagedSelect(() =>
        Promise.resolve({ data: [{ id: 'c1', first_name: 'Anna' }], error: null }),
      ),
      update: () => ({
        eq: () => ({
          select: () => ({ single: () => Promise.resolve({ data: saved, error: null }) }),
        }),
      }),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE, useValue: { from } },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: AuthService, useValue: { authUserId: signal('anna'), applyOwnContact } },
      ],
    });
    const service = TestBed.inject(ContactService);
    await service.getAll();

    await service.updateContact('c1', { first_name: 'Annabel' });

    expect(applyOwnContact).toHaveBeenCalledWith(saved);
  });
});
