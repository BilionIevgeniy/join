import { describe, expect, it } from 'vitest';
import { Contact } from './contact.model';
import { groupContacts } from './group-contacts';

describe('groupContacts', () => {
  it('sorts the sections and the names in them', () => {
    const contacts = ['ben', 'Anna', 'Bea'].map((firstName) => ({ firstName }) as Contact);

    expect(
      groupContacts(contacts).map(({ letter, contacts }) => [
        letter,
        contacts.map((contact) => contact.firstName),
      ]),
    ).toEqual([
      ['A', ['Anna']],
      ['B', ['Bea', 'ben']],
    ]);
  });

  it('has no sections without contacts', () => {
    expect(groupContacts([])).toEqual([]);
  });
});
