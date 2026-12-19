import { Contact } from '@features/contacts';
import { Task } from './task.model';

/**
 * The contacts the form offers for a task: the loaded ones, and assignees they lack, such as a
 * contact someone else has created since the load. Without them the form would keep such an
 * assignee but neither show nor remove it.
 */
export function selectableContacts(contacts: readonly Contact[], task?: Task): Contact[] {
  const known = new Set(contacts.map(({ id }) => id));
  return [...contacts, ...(task?.assignees ?? []).filter(({ id }) => !known.has(id))];
}
