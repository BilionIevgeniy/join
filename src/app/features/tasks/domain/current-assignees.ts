import { Contact } from '@features/contacts';
import { Task } from './task.model';

/**
 * A task's assignees as the contact list knows them now. A task keeps a copy of its contacts
 * from the moment it was loaded; without this, a contact deleted in this tab stayed on the
 * task, the edit form sent its id again, and the database refused the save.
 * - a contact deleted in this session is dropped
 * - a contact in the list is shown as it is now (an edited name, new initials)
 * - a contact the list does not know keeps its copy: when the contacts failed to load, saving
 *   must not remove every assignee
 * @returns The same task object when nothing changed, so the board does not render it again.
 */
export function withCurrentAssignees(
  task: Task,
  contactsById: Readonly<Record<string, Contact>>,
  deletedIds: ReadonlySet<string>,
): Task {
  const assigned = task.assigned_contacts ?? [];
  const current = assigned
    .filter(({ contact }) => !!contact && !deletedIds.has(contact.id))
    .map(({ contact }) => ({ contact: currentContact(contact, contactsById[contact.id]) }));
  const isUnchanged =
    current.length === assigned.length &&
    current.every(({ contact }, index) => contact === assigned[index].contact);
  return isUnchanged ? task : { ...task, assigned_contacts: current };
}

/**
 * The listed contact when it shows differently, else the task's own copy: the board loads both
 * separately, so equal contacts are different objects, and every card would render again.
 */
function currentContact(copy: Contact, listed: Contact | undefined): Contact {
  if (!listed) return copy;
  const isShownTheSame = SHOWN_FIELDS.every((field) => listed[field] === copy[field]);
  return isShownTheSame ? copy : listed;
}

const SHOWN_FIELDS = ['first_name', 'last_name', 'initials', 'color'] as const;
