import { Database, Json } from '@core/supabase/database.types';
import { Contact } from '@features/contacts';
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

/** A `tasks` row as the board query returns it, with the assignees joined through `task_contacts`. */
export type TaskRowWithContacts = Database['public']['Tables']['tasks']['Row'] & {
  assigned_contacts: { contact: Contact }[];
};

/**
 * Maps a task row from Supabase to the app's {@link Task}: nullable text columns become
 * empty strings, and the text and jsonb columns get the app's narrower types. The casts are
 * safe because check constraints on `tasks` refuse any other status, priority, category or
 * subtask/file shape, whoever writes (migration `data_limits`); feature 6 replaces this with tested
 * mappers per repository (context/features/plan/6.stores-repositories-data-contract.md).
 */
export function normalizeTask(row: TaskRowWithContacts): Task {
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
    assigned_contacts: row.assigned_contacts,
  };
}

// ============================================================
//  Helper map of statuses → label for UI
// ============================================================
