import { describe, expect, it } from 'vitest';
import { Contact } from '@core/models/contact.model';
import { canDeleteContact, canEditContact, generateInitials } from './contact.utils';

function contact(authUserId: string | null): Contact {
  return {
    id: 'c1',
    first_name: 'Anna',
    last_name: 'Arendt',
    email: 'anna@example.com',
    phone: null,
    color: '#FF7A00',
    initials: 'AA',
    auth_user_id: authUserId,
  };
}

describe('canEditContact', () => {
  it('allows a contact without an account', () => {
    expect(canEditContact(contact(null), 'me')).toBe(true);
  });

  it("allows the signed-in user's own contact", () => {
    expect(canEditContact(contact('me'), 'me')).toBe(true);
  });

  it("refuses another account's contact", () => {
    expect(canEditContact(contact('someone-else'), 'me')).toBe(false);
  });

  it("refuses a demo visitor's own Guest contact, which the form cannot save", () => {
    expect(canEditContact(contact('me'), 'me', true)).toBe(false);
  });

  it('refuses a contact with an account when nobody is signed in', () => {
    expect(canEditContact(contact('someone'), null)).toBe(false);
  });
});

describe('canDeleteContact', () => {
  it('allows only a contact without an account', () => {
    expect(canDeleteContact(contact(null))).toBe(true);
    expect(canDeleteContact(contact('me'))).toBe(false);
  });
});

describe('generateInitials', () => {
  it.each([
    ['anna', 'arendt', 'AA'],
    ['Guest', '', 'G'],
    ['Eve', 'ßmith', 'ES'],
    ['ßa', 'ßb', 'SS'],
  ])('makes one capital letter per name: %s %s', (first, last, initials) => {
    expect(generateInitials(first, last)).toBe(initials);
  });
});
