import { describe, expect, it } from 'vitest';
import { ContactDraft } from '../domain/contact.model';
import { ContactRow, toContact, toContactInsert, toContactUpdate } from './contact.mapper';

const row: ContactRow = {
  id: 'c1',
  first_name: 'Anna',
  last_name: 'Arendt',
  email: 'anna@example.com',
  phone: null,
  color: '#FF7A00',
  initials: 'AA',
  auth_user_id: 'u1',
  created_at: '2026-12-01T10:00:00Z',
  workspace_id: 'w1',
};
const draft: ContactDraft = {
  firstName: 'Emil',
  lastName: 'Erle',
  email: 'emil@example.com',
  phone: '+49 1',
};

describe('toContact', () => {
  it('gives the app its own names and no database-only column', () => {
    expect(toContact(row)).toEqual({
      id: 'c1',
      firstName: 'Anna',
      lastName: 'Arendt',
      email: 'anna@example.com',
      phone: null,
      color: '#FF7A00',
      initials: 'AA',
      authUserId: 'u1',
    });
  });
});

describe('a saved draft', () => {
  const columns = {
    first_name: 'Emil',
    last_name: 'Erle',
    email: 'emil@example.com',
    phone: '+49 1',
    initials: 'EE',
  };

  it('gets its workspace, its initials and a color when it is new', () => {
    expect(toContactInsert('w1', draft)).toEqual({
      ...columns,
      workspace_id: 'w1',
      color: expect.stringMatching(/^#[0-9A-F]{6}$/),
    });
  });

  it('gets new initials but keeps its color when it is edited', () => {
    expect(toContactUpdate(draft)).toEqual(columns);
  });
});
