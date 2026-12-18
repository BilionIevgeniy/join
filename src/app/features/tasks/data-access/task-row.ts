import { Database, Json } from '@core/supabase/database.types';
import { Contact, ContactRow, toContact } from '@features/contacts';
import {
  Subtask,
  Task,
  TaskCategory,
  TaskFile,
  TaskPriority,
  TaskStatus,
} from '../domain/task.model';

/**
 * Hands a value of the app's own types (subtasks, files, task DTOs) to a jsonb column or
 * parameter. Interfaces have no index signature, so TypeScript cannot see that they are
 * JSON; they hold only strings, numbers and booleans. Feature 6 moves this into the mappers.
 */
export function toJson(value: object): NonNullable<Json> {
  return value as NonNullable<Json>;
}

/** A `tasks` row as the table and the task RPCs return it. */
export type TaskRow = Database['public']['Tables']['tasks']['Row'];

/** A `tasks` row as the board query returns it, with the assignees joined through `task_contacts`. */
export type TaskRowWithContacts = TaskRow & {
  assigned_contacts: { contact: ContactRow }[];
};

/**
 * Maps a task row from Supabase to the app's {@link Task}: nullable text columns become
 * empty strings, and the text and jsonb columns get the app's narrower types. The casts are
 * safe because check constraints on `tasks` refuse any other status, priority, category or
 * subtask/file shape, whoever writes (migration `data_limits`); feature 6 replaces this with tested
 * mappers per repository (context/features/plan/6.stores-repositories-data-contract.md).
 */
export function normalizeTask(row: TaskRowWithContacts): Task {
  return toTask(
    row,
    row.assigned_contacts.map(({ contact }) => toContact(contact)),
  );
}

function toTask(row: TaskRow, assignees: Contact[]): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    status: row.status as TaskStatus,
    priority: row.priority as TaskPriority,
    category: row.category as TaskCategory,
    subtasks: row.subtasks as unknown as Subtask[],
    files: row.files as unknown as TaskFile[],
    due_date: row.due_date ?? '',
    created_at: row.created_at ?? '',
    assigned_contacts: assignees.map((contact) => ({ contact })),
  };
}

/**
 * A saved task from the row a task RPC returned, with the assignees the user picked, taken from
 * the loaded contacts. Used when the task cannot be read back after a committed save, so it is
 * a best guess until the next load: an assignee missing from the loaded list is not shown, and
 * a task someone deleted in between stays on the board.
 */
export function taskFromSavedRow(
  row: TaskRow,
  contactIds: string[],
  contactsById: Readonly<Record<string, Contact>>,
): Task {
  const assigned = contactIds
    .map((id) => contactsById[id])
    .filter((contact) => contact !== undefined);
  return toTask(row, assigned);
}
