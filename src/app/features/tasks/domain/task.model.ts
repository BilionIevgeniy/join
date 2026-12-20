import { Contact } from '@features/contacts';

// ============================================================
//  ENUMS
// ============================================================

export type TaskStatus = 'todo' | 'inProgress' | 'awaitingFeedback' | 'done';

/** All task statuses, in board column order. */
export const ALL_TASK_STATUSES: TaskStatus[] = ['todo', 'inProgress', 'awaitingFeedback', 'done'];

export type TaskPriority = 'urgent' | 'medium' | 'low';

export type TaskCategory = 'User Story' | 'Technical Task';

// ============================================================
//  SUBTASK — stored as jsonb array inside tasks table
// ============================================================

/** A single checklist item within a {@link Task}, stored inline as part of the task's jsonb column. */
export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

// ============================================================
//  TASK FILE — stored as jsonb array inside tasks table
// ============================================================

/**
 * A single file attached to a {@link Task}, stored inline as part of the
 * task's jsonb `files` column. `size` is the size in bytes after compression
 * (not the larger size of the Base64-encoded `data` string). `data` holds
 * the file content Base64-encoded — see {@link buildTaskFile}.
 */
export interface TaskFile {
  id: string;
  name: string;
  type: string;
  size: number;
  createdAt: string;
  data: string;
}

// ============================================================
//  TASK
// ============================================================

export interface Task {
  id: string;
  /** The short name people use (`#42`): unique in the workspace, given by the database. */
  number: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  subtasks: Subtask[];
  files: TaskFile[];
  /** A date as `YYYY-MM-DD`, without a time zone. */
  dueDate: string | null;
  /** An ISO timestamp. */
  createdAt: string;
  assignees: Contact[];
  /** Raised by the database with every change; a save names the one its form was opened with. */
  version: number;
}

/** What the user fills in to create or change a task. */
export interface TaskDraft {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  subtasks: Subtask[];
  files: TaskFile[];
  dueDate: string;
  assigneeIds: string[];
}

// ============================================================
//  Helper map of statuses → label for UI
// ============================================================

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  inProgress: 'In progress',
  awaitingFeedback: 'Awaiting feedback',
  done: 'Done',
};

// ============================================================
//  Helper map of priorities → label for UI
// ============================================================

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  urgent: 'Urgent',
  medium: 'Medium',
  low: 'Low',
};

/** Filename of the priority icon asset for a given priority (e.g. `urgent-prio-icon.svg`). */
export function getPriorityIconUrl(priority: TaskPriority): string {
  return `${priority}-prio-icon.svg`;
}

/**
 * BEM modifier class for a task's category, scoped to the given block name.
 * Used by task-card and task-modal, which render the same category pill under
 * different block names (`task-card__category--...` vs `task-modal__category--...`).
 */
export function getCategoryModifierClass(category: TaskCategory, block: string): string {
  const modifier = category === 'User Story' ? 'user-story' : 'technical-task';
  return `${block}__category--${modifier}`;
}
