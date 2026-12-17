import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPABASE } from '@core/supabase/supabase-client';
import { AuthService } from './auth.service';
import { ContactService } from './contact.service';

// The service lives as long as the tab; its data must not outlive the user it was loaded for.
describe('ContactService when the user changes', () => {
  const authUserId = signal<string | null>(null);
  let answer: (rows: object[]) => void;
  let service: ContactService;

  beforeEach(() => {
    authUserId.set('anna');
    const select = vi.fn(
      () =>
        new Promise((resolve) => {
          answer = (rows) => resolve({ data: rows, error: null });
        }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE, useValue: { from: () => ({ select }) } },
        { provide: AuthService, useValue: { authUserId } },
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
});
