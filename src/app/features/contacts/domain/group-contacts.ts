import { Contact } from './contact.model';
import { groupLetter } from './group-letter';

/** One section of the contact list. */
export interface ContactGroup {
  letter: string;
  contacts: Contact[];
}

/** The contacts in A–Z sections, sorted by first name within each. */
export function groupContacts(contacts: readonly Contact[]): ContactGroup[] {
  const groups = new Map<string, Contact[]>();
  for (const contact of [...contacts].sort((a, b) => a.firstName.localeCompare(b.firstName))) {
    const letter = groupLetter(contact.firstName);
    groups.set(letter, [...(groups.get(letter) ?? []), contact]);
  }
  return [...groups.keys()].sort().map((letter) => ({ letter, contacts: groups.get(letter)! }));
}
