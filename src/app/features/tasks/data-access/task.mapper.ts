import { Database, Json } from '@core/supabase/database.types';
import { Contact, ContactRow, toContact } from '@features/contacts';
import {
  Subtask,
  Task,
  TaskCategory,
  TaskDraft,
  TaskFile,
  TaskPriority,
  TaskStatus,
} from '../domain/task.model';

/** A `tasks` row as the table and the task RPCs return it. */
export type TaskRow = Database['public']['Tables']['tasks']['Row'];

/** A `tasks` row as the board query returns it, with the assignees joined through `task_contacts`. */
export type TaskRowWithContacts = TaskRow & {
  assigned_contacts: { contact: ContactRow }[];
};

export function toTask(row: TaskRowWithContacts): Task {
  return withAssignees(
    row,
    row.assigned_contacts.map(({ contact }) => toContact(contact)),
  );
}

/**
 * A saved task from the row a task RPC returned, with the assignees the user picked, taken from
 * the loaded contacts. Used when the task cannot be read back after a committed save, so it is
 * a best guess until the next load: an assignee missing from the loaded list is not shown, and
 * a task someone deleted in between stays on the board.
 */
export function toSavedTask(
  row: TaskRow,
  assigneeIds: readonly string[],
  contactsById: Readonly<Record<string, Contact>>,
): Task {
  return withAssignees(
    row,
    assigneeIds.map((id) => contactsById[id]).filter((contact) => contact !== undefined),
  );
}

/** The `task_data` parameter of the task RPCs; the assignees are a parameter of their own. */
export function toTaskData(draft: TaskDraft): NonNullable<Json> {
  return {
    title: draft.title,
    description: draft.description,
    status: draft.status,
    priority: draft.priority,
    category: draft.category,
    subtasks: toJson(draft.subtasks),
    files: toJson(draft.files),
    due_date: draft.dueDate,
  };
}

/**
 * Hands subtasks or files to a jsonb column. Interfaces have no index signature, so TypeScript
 * cannot see that they are JSON; they hold only strings, numbers and booleans.
 */
export function toJson(value: Subtask[] | TaskFile[]): NonNullable<Json> {
  return value as unknown as NonNullable<Json>;
}

/**
 * The casts are safe because check constraints on `tasks` refuse any other status, priority,
 * category or subtask/file shape, whoever writes (migration `data_limits`).
 */
function withAssignees(row: TaskRow, assignees: Contact[]): Task {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    description: row.description ?? '',
    status: row.status as TaskStatus,
    priority: row.priority as TaskPriority,
    category: row.category as TaskCategory,
    subtasks: row.subtasks as unknown as Subtask[],
    files: row.files as unknown as TaskFile[],
    dueDate: row.due_date,
    createdAt: row.created_at ?? '',
    assignees,
    version: row.version,
  };
}
