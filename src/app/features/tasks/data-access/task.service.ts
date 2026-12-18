import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { DataError } from '@shared/util/data-error';
import { AuthService } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Subtask, Task, TaskDraft, TaskStatus } from '../domain/task.model';
import { TASK_REPOSITORY } from './task.repository';
import { PendingWrites } from './pending-writes';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { withLoading } from '@shared/util/with-loading';
import { toMapById } from '@shared/util/to-map-by-id';
import { injectToday } from '@core/time/inject-today';
import { ContactService } from '@features/contacts';
import { withCurrentAssignees } from '../domain/current-assignees';
import { byCreation } from '../domain/task-order';
import { countOpenUrgent, nextOpenDeadline } from '../domain/summary-rules';
import { taskSaveErrorMessage } from '../domain/task-save-error-message';

export const TASK_GONE_MESSAGE = 'This task no longer exists.';

/** How a quick change ended: saved, refused because the task is gone, or failed and rolled back. */
export type WriteOutcome = 'ok' | 'gone' | 'failed';

/** The tasks of the signed-in user: their state, quick changes with rollback, and the messages. */
@Injectable({ providedIn: 'root' })
export class TaskService {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private repository = inject(TASK_REPOSITORY);
  private toast = inject(ToastService);
  private authService = inject(AuthService);
  private contactService = inject(ContactService);
  private today = injectToday();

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
  private pendingWrites = new PendingWrites();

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
  upcomingDeadline = computed(() => nextOpenDeadline(this.tasks(), this.today()));

  // ─── CRUD ──────────────────────────────────────────────────────

  /** Loads all tasks (with joined assigned contacts) from Supabase into local state. */
  async getAll(): Promise<void> {
    const userId = this.authService.authUserId();
    await withLoading(this.isLoading, async () => {
      try {
        const tasks = await this.repository.loadAll();
        if (!this.isCurrentUser(userId)) return;
        this.tasksMap.set(toMapById(tasks));
      } catch (err) {
        this.reportFailure(userId, 'getAll tasks', err, 'Failed to load tasks.');
      }
    });
  }

  async addTask(draft: TaskDraft): Promise<Task | null> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const task = await this.repository.add(draft, this.contactService.contactsById());
        return this.showSaved(userId, task, 'Task created successfully.');
      } catch (err) {
        const message = taskSaveErrorMessage(err, 'Failed to create task.');
        this.reportFailure(userId, 'addTask', err, message);
        return null;
      }
    });
  }

  /** Changes a task; says so and returns `null` when someone else has deleted it. */
  async updateTask(id: string, draft: TaskDraft): Promise<Task | null> {
    if (!this.hasTask(id)) {
      this.toast.error(TASK_GONE_MESSAGE);
      return null;
    }
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        const task = await this.repository.update(id, draft, this.contactService.contactsById());
        return this.showSaved(userId, task, 'Task updated successfully.');
      } catch (err) {
        if (isGone(err) && this.isCurrentUser(userId)) {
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
      'status',
      newStatus,
      () => this.repository.move(id, newStatus),
      'moveTask',
      'Failed to move task.',
    );
  }

  /** Replaces a task's subtasks, updating the UI optimistically before the server confirms. */
  updateSubtasks(id: string, subtasks: Subtask[]): Promise<WriteOutcome> {
    return this.applyOptimisticUpdate(
      id,
      'subtasks',
      subtasks,
      () => this.repository.updateSubtasks(id, subtasks),
      'updateSubtasks',
      'Failed to update subtasks.',
    );
  }

  /**
   * Deletes a task. One that someone else deleted first counts as deleted: what the user wanted
   * is done.
   */
  async deleteTask(id: string): Promise<boolean> {
    const userId = this.authService.authUserId();
    return withLoading(this.isSaving, async () => {
      try {
        await this.repository.delete(id);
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
   * (status, subtasks) that don't need the full round-trip of a save.
   * A write that changed no row means someone else deleted the task: it leaves the board with
   * a message instead of a false success. A task the user deleted meanwhile is never brought
   * back by a rollback, and gets no message. A failure touches only this write's field, and only
   * once every write for that field has answered ({@link PendingWrites}): it then shows what the
   * server holds, so a later move or toggle that worked stays and two failures leave nothing.
   * @param field - the one field this write changes
   * @param value - its new value
   * @param persist - performs the actual write
   * @param operation - short label used in the console error log
   * @param userMessage - shown via a toast if `persist` fails
   */
  private async applyOptimisticUpdate<K extends 'status' | 'subtasks'>(
    id: string,
    field: K,
    value: Task[K],
    persist: () => Promise<void>,
    operation: string,
    userMessage: string,
  ): Promise<WriteOutcome> {
    const existing = this.tasksMap()[id];
    if (!existing) return 'gone';
    const key = `${id}:${field}`;
    const seq = this.pendingWrites.start(key, existing[field]);
    const userId = this.authService.authUserId();
    this.setOne({ ...existing, [field]: value });
    try {
      await persist();
      this.settleField(userId, id, field, this.pendingWrites.settle(key, seq, { value }));
      return 'ok';
    } catch (err) {
      this.settleField(userId, id, field, this.pendingWrites.settle(key, seq, null));
      if (isGone(err)) {
        if (this.isCurrentUser(userId)) this.dropGoneTask(id);
        return 'gone';
      }
      if (this.isCurrentUser(userId) && this.hasTask(id)) {
        logAndNotify(this.toast, operation, err, userMessage);
      }
      return 'failed';
    }
  }

  /** A write that changed no row: someone else deleted the task. A task already gone stays quiet. */
  private dropGoneTask(id: string): void {
    if (!this.hasTask(id)) return;
    this.removeOne(id);
    this.toast.error(TASK_GONE_MESSAGE);
  }

  /** Shows what the server holds once the last write for the field has answered. */
  private settleField<K extends 'status' | 'subtasks'>(
    userId: string | null,
    id: string,
    field: K,
    settled: { value: unknown } | undefined,
  ): void {
    const current = this.tasksMap()[id];
    if (!settled || !current || !this.isCurrentUser(userId)) return;
    const value = settled.value as Task[K];
    if (current[field] !== value) this.setOne({ ...current, [field]: value });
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
    this.tasksMap.update((map) => ({ ...map, [task.id]: task }));
  }

  private removeOne(id: string): void {
    this.tasksMap.update((map) => {
      const next = { ...map };
      delete next[id];
      return next;
    });
  }

  /** One board column, oldest task first. */
  private filterByStatus(status: TaskStatus): Task[] {
    return this.tasks()
      .filter((t) => t.status === status)
      .sort(byCreation);
  }

  /** @returns The saved task, or `null` when the user has changed meanwhile. */
  private showSaved(userId: string | null, task: Task, message: string): Task | null {
    if (!this.isCurrentUser(userId)) return null;
    this.setOne(task);
    this.toast.success(message);
    return task;
  }
}

function isGone(err: unknown): boolean {
  return err instanceof DataError && err.code === 'gone';
}
