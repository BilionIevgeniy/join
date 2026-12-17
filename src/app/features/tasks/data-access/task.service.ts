/**
 * TaskService — CRUD over Supabase `tasks` table.
 *
 * Read:   .select() with nested join through task_contacts
 * Create: .rpc('create_task_with_contacts') — transactional
 * Update: .rpc('update_task_with_contacts') — transactional
 * Delete: .delete() — only tasks row, task_contacts cascade deletes automatically
 * Move:   .update() — only status field, no contacts change needed
 */
import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { SUPABASE } from '@core/supabase/supabase-client';
import { AuthService } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Task, TaskStatus, CreateTaskDto, UpdateTaskDto, Subtask } from '../domain/task.model';
import { normalizeTask, TaskRow, taskFromSavedRow, toJson } from './task-row';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { withLoading } from '@shared/util/with-loading';
import { ContactService } from '@features/contacts';
import { withCurrentAssignees } from '../domain/current-assignees';
import { countOpenUrgent, nextOpenDeadline } from '../domain/summary-rules';
import { taskSaveErrorMessage } from '../domain/task-save-error-message';

/** The local date as `YYYY-MM-DD`; "now" moves to the CLOCK token in feature 6. */
function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const TASK_GONE_MESSAGE = 'This task no longer exists.';

/** How a quick change ended: saved, refused because the task is gone, or failed and rolled back. */
export type WriteOutcome = 'ok' | 'gone' | 'failed';
import { toMapById } from '@shared/util/to-map-by-id';

// Selects a task row together with its assigned contacts via the task_contacts join table.
const TASK_WITH_CONTACTS_SELECT = `
  *,
  assigned_contacts:task_contacts(
    contact:contacts(*)
  )
`;

@Injectable({ providedIn: 'root' })
export class TaskService {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private supabase = inject(SUPABASE);
  private toast = inject(ToastService);
  private authService = inject(AuthService);
  private contactService = inject(ContactService);

  // ─── STATE ────────────────────────────────────────────────
  /**
   * Keyed by the signed-in user: a sign-out or another user empties it by itself, so a demo
   * session in the same tab never shows the previous user's tasks (architecture rule 3a).
   */
  private tasksMap = linkedSignal<string | null, Record<string, Task>>({
    source: this.authService.authUserId,
    computation: () => ({}),
  });
  /** True while the board loads; MainLayout shows its loader instead of the page. */
  isLoading = signal(false);
  /** True while a task is created, changed or deleted; the page and its form stay. */
  isSaving = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  /** All tasks, with their assignees as the contact list knows them now. */
  tasks = computed(() => {
    const contactsById = this.contactService.contactsById();
    const deletedIds = this.contactService.deletedContactIds();
    return Object.values(this.tasksMap()).map((task) =>
      withCurrentAssignees(task, contactsById, deletedIds),
    );
  });

  // Board columns — template just reads these signals
  todoTasks = computed(() => this.filterByStatus('todo'));
  inProgressTasks = computed(() => this.filterByStatus('inProgress'));
  awaitingFeedbackTasks = computed(() => this.filterByStatus('awaitingFeedback'));
  doneTasks = computed(() => this.filterByStatus('done'));

  // Summary statistics
  totalTasks = computed(() => this.tasks().length);
  urgentCount = computed(() => countOpenUrgent(this.tasks()));
  inProgressCount = computed(() => this.inProgressTasks().length);
  awaitingCount = computed(() => this.awaitingFeedbackTasks().length);
  todoCount = computed(() => this.todoTasks().length);
  doneCount = computed(() => this.doneTasks().length);

  /** Nearest due date of an open task, from today on (for the Summary page). */
  upcomingDeadline = computed(() => nextOpenDeadline(this.tasks(), localDate(new Date())));

  // ─── CRUD ──────────────────────────────────────────────────────

  /** Loads all tasks (with joined assigned contacts) from Supabase into local state. */
  async getAll(): Promise<void> {
    const userId = this.authService.authUserId();
    await withLoading(this.isLoading, async () => {
      try {
        const { data, error } = await this.supabase.from('tasks').select(TASK_WITH_CONTACTS_SELECT);
        if (!this.isCurrentUser(userId)) return;
        if (error) throw error;
        this.tasksMap.set(toMapById(data.map(normalizeTask)));
      } catch (err) {
        this.reportFailure(userId, 'getAll tasks', err, 'Failed to load tasks.');
      }
    });
  }

  /** Transactional create — inserts the task and its task_contacts rows in one RPC call. */
  async addTask(dto: CreateTaskDto): Promise<Task | null> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const { contact_ids, ...taskData } = dto;
        return await this.saveTaskViaRpc(
          userId,
          () =>
            this.supabase.rpc('create_task_with_contacts', {
              task_data: toJson(taskData),
              contact_ids: contact_ids ?? [],
            }),
          contact_ids ?? [],
          'Task created successfully.',
        );
      } catch (err) {
        const message = taskSaveErrorMessage(err, 'Failed to create task.');
        this.reportFailure(userId, 'addTask', err, message);
        return null;
      }
    });
  }

  /** Transactional update — updates the task and replaces its task_contacts rows in one RPC call. */
  async updateTask(id: string, dto: UpdateTaskDto): Promise<Task | null> {
    if (!this.hasTask(id)) {
      this.toast.error(TASK_GONE_MESSAGE);
      return null;
    }
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const { contact_ids, ...taskData } = dto;
        return await this.saveTaskViaRpc(
          userId,
          () =>
            this.supabase.rpc('update_task_with_contacts', {
              p_task_id: id,
              task_data: toJson(taskData),
              contact_ids: contact_ids ?? [],
            }),
          contact_ids ?? [],
          'Task updated successfully.',
        );
      } catch (err) {
        // The RPC says P0002 when someone else deleted the task: the board drops it too.
        if ((err as { code?: unknown } | null)?.code === 'P0002' && this.isCurrentUser(userId)) {
          this.removeOne(id);
          this.toast.error(TASK_GONE_MESSAGE);
          return null;
        }
        const message = taskSaveErrorMessage(err, 'Failed to update task.');
        this.reportFailure(userId, 'updateTask', err, message);
        return null;
      }
    });
  }

  /** Whether the task is on the board; a page closes a dialog of a task that is gone. */
  hasTask(id: string): boolean {
    return !!this.tasksMap()[id];
  }

  /** Moves a task to a new status, updating the UI optimistically before the server confirms. */
  moveTask(id: string, newStatus: TaskStatus): Promise<WriteOutcome> {
    return this.applyOptimisticUpdate(
      id,
      (task) => ({ ...task, status: newStatus }),
      () => this.supabase.from('tasks').update({ status: newStatus }).eq('id', id).select('id'),
      'moveTask',
      'Failed to move task.',
    );
  }

  /** Replaces a task's subtasks, updating the UI optimistically before the server confirms. */
  updateSubtasks(id: string, subtasks: Subtask[]): Promise<WriteOutcome> {
    return this.applyOptimisticUpdate(
      id,
      (task) => ({ ...task, subtasks }),
      () =>
        this.supabase
          .from('tasks')
          .update({ subtasks: toJson(subtasks) })
          .eq('id', id)
          .select('id'),
      'updateSubtasks',
      'Failed to update subtasks.',
    );
  }

  /**
   * Deletes a task; `task_contacts` rows cascade-delete automatically. A task that someone else
   * deleted first counts as deleted: what the user wanted is done.
   */
  async deleteTask(id: string): Promise<boolean> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const { error } = await this.supabase.from('tasks').delete().eq('id', id).select('id');
        if (error) throw error;
        if (!this.isCurrentUser(userId)) return false;
        this.removeOne(id);
        this.toast.success('Task deleted successfully.');
        return true;
      } catch (err) {
        this.reportFailure(userId, 'deleteTask', err, 'Failed to delete task.');
        return false;
      }
    });
  }

  // ─── PRIVATE ──────────────────────────────────────────────────

  /**
   * Applies a local update immediately (optimistic), persists it, and rolls back
   * to the previous value if the request fails. Used by field-only updates
   * (status, subtasks) that don't need the full create/update RPC round-trip.
   * A write that changed no row means someone else deleted the task: it leaves the board with
   * a message instead of a false success. A task the user deleted meanwhile is never brought
   * back by a rollback, and gets no message.
   * @param updater - derives the new local task from the existing one
   * @param persist - performs the actual write and returns the ids of the changed rows
   * @param operation - short label used in the console error log
   * @param userMessage - shown via a toast if `persist` fails
   */
  private async applyOptimisticUpdate(
    id: string,
    updater: (task: Task) => Task,
    persist: () => PromiseLike<{ data: unknown[] | null; error: unknown }>,
    operation: string,
    userMessage: string,
  ): Promise<WriteOutcome> {
    const existing = this.tasksMap()[id];
    if (!existing) return 'gone';
    const userId = this.authService.authUserId();
    this.setOne(updater(existing));
    try {
      const { data, error } = await persist();
      if (error) throw error;
      if (data?.length) return 'ok';
      if (this.isCurrentUser(userId) && this.hasTask(id)) {
        this.removeOne(id);
        this.toast.error(TASK_GONE_MESSAGE);
      }
      return 'gone';
    } catch (err) {
      if (!this.isCurrentUser(userId) || !this.hasTask(id)) return 'failed';
      this.setOne(existing);
      logAndNotify(this.toast, operation, err, userMessage);
      return 'failed';
    }
  }

  /** Whether the user who started a request is still signed in; a late answer is dropped. */
  private isCurrentUser(userId: string | null): boolean {
    return this.authService.authUserId() === userId;
  }

  /** Reports a failed request to the user who started it, and to nobody else. */
  private reportFailure(
    userId: string | null,
    operation: string,
    err: unknown,
    userMessage: string,
  ): void {
    if (this.isCurrentUser(userId)) logAndNotify(this.toast, operation, err, userMessage);
  }

  private setOne(task: Task): void {
    if (!task.id) return;
    this.tasksMap.update((map) => ({ ...map, [task.id!]: task }));
  }

  private removeOne(id: string): void {
    this.tasksMap.update((map) => {
      const next = { ...map };
      delete next[id];
      return next;
    });
  }

  private filterByStatus(status: TaskStatus): Task[] {
    return this.tasks().filter((t) => t.status === status);
  }

  /**
   * Calls a create/update RPC, then reloads the affected task with joined contacts.
   * Shared by {@link addTask} and {@link updateTask}, which only differ in the RPC call.
   * Once the RPC has committed, the save counts as done even if the reload fails: the task is
   * then built from the row the RPC returned, so the form closes and a second click cannot
   * create the task twice.
   * @returns The saved task, or `null` when the user has changed meanwhile.
   */
  private async saveTaskViaRpc(
    userId: string | null,
    call: () => PromiseLike<{ data: TaskRow | null; error: unknown }>,
    contactIds: string[],
    successMessage: string,
  ): Promise<Task | null> {
    const { data, error } = await call();
    if (error || !data) throw error ?? new Error('The RPC returned no task');
    if (!this.isCurrentUser(userId)) return null;
    const task =
      (await this.fetchOne(data.id)) ??
      taskFromSavedRow(data, contactIds, this.contactService.contactsById());
    if (!this.isCurrentUser(userId)) return null;
    this.setOne(task);
    this.toast.success(successMessage);
    return task;
  }

  /** One task with joined contacts, or `null` when it cannot be read right now. */
  private async fetchOne(id: string): Promise<Task | null> {
    try {
      const { data, error } = await this.supabase
        .from('tasks')
        .select(TASK_WITH_CONTACTS_SELECT)
        .eq('id', id)
        .single();
      return error || !data ? null : normalizeTask(data);
    } catch {
      return null;
    }
  }
}
