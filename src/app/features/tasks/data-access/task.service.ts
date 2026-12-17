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
import { normalizeTask, TaskRow, toJson } from './task-row';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { withLoading } from '@shared/util/with-loading';
import { ContactService } from '@features/contacts';
import { withCurrentAssignees } from '../domain/current-assignees';
import { taskSaveErrorMessage } from '../domain/task-save-error-message';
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
  urgentCount = computed(() => this.tasks().filter((t) => t.priority === 'urgent').length);
  inProgressCount = computed(() => this.inProgressTasks().length);
  awaitingCount = computed(() => this.awaitingFeedbackTasks().length);
  todoCount = computed(() => this.todoTasks().length);
  doneCount = computed(() => this.doneTasks().length);

  // Nearest deadline (for Summary page) — excludes dates before today
  upcomingDeadline = computed(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const withDates = this.tasks()
      .filter((t) => t.due_date && new Date(t.due_date).getTime() >= today.getTime())
      .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime());
    return withDates[0]?.due_date ?? null;
  });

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
    const existing = this.tasksMap()[id];
    if (!existing) return null;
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
        const message = taskSaveErrorMessage(err, 'Failed to update task.');
        this.reportFailure(userId, 'updateTask', err, message);
        return null;
      }
    });
  }

  /** Moves a task to a new status, updating the UI optimistically before the server confirms. */
  async moveTask(id: string, newStatus: TaskStatus): Promise<void> {
    await this.applyOptimisticUpdate(
      id,
      (task) => ({ ...task, status: newStatus }),
      () => this.supabase.from('tasks').update({ status: newStatus }).eq('id', id),
      'moveTask',
      'Failed to move task.',
    );
  }

  /** Replaces a task's subtasks, updating the UI optimistically before the server confirms. */
  async updateSubtasks(id: string, subtasks: Subtask[]): Promise<void> {
    await this.applyOptimisticUpdate(
      id,
      (task) => ({ ...task, subtasks }),
      () =>
        this.supabase
          .from('tasks')
          .update({ subtasks: toJson(subtasks) })
          .eq('id', id),
      'updateSubtasks',
      'Failed to update subtasks.',
    );
  }

  /** Deletes a task; `task_contacts` rows cascade-delete automatically. */
  async deleteTask(id: string): Promise<boolean> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const { error } = await this.supabase.from('tasks').delete().eq('id', id);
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
   * @param updater - derives the new local task from the existing one
   * @param persist - performs the actual write; only its `error` is checked
   * @param operation - short label used in the console error log
   * @param userMessage - shown via a toast if `persist` fails
   */
  private async applyOptimisticUpdate(
    id: string,
    updater: (task: Task) => Task,
    persist: () => PromiseLike<{ error: unknown }>,
    operation: string,
    userMessage: string,
  ): Promise<void> {
    const existing = this.tasksMap()[id];
    if (!existing) return;
    const userId = this.authService.authUserId();
    this.setOne(updater(existing));
    try {
      const { error } = await persist();
      if (error) throw error;
    } catch (err) {
      if (!this.isCurrentUser(userId)) return;
      this.setOne(existing);
      logAndNotify(this.toast, operation, err, userMessage);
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
    const task = (await this.fetchOne(data.id)) ?? this.fromSavedRow(data, contactIds);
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

  /** The saved task from the RPC's row, with the assignees the user picked from the loaded contacts. */
  private fromSavedRow(row: TaskRow, contactIds: string[]): Task {
    const contactsById = this.contactService.contactsById();
    const assigned = contactIds
      .map((id) => contactsById[id])
      .filter((contact) => contact !== undefined)
      .map((contact) => ({ contact }));
    return normalizeTask({ ...row, assigned_contacts: assigned });
  }
}
