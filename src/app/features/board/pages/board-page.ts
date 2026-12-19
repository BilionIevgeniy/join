import { Component, computed, inject, signal, DestroyRef } from '@angular/core';
import { Router } from '@angular/router';
import {
  selectableContacts,
  STATUS_LABELS,
  Subtask,
  Task,
  TaskDraft,
  TasksStore,
  TaskStatus,
  UpdateOutcome,
} from '@features/tasks';
import { ContactsStore } from '@features/contacts';
import { ModalRef, ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { RoutesEnum } from '@core/navigation/route-paths';
import { injectToday } from '@core/time/inject-today';
import { Button } from '@shared/ui/button/button';
import { SearchInput } from '@shared/ui/search-input/search-input';
import { BoardColumns } from '../ui/board-columns/board-columns';
import { TaskForm, TaskDetail } from '@features/tasks/ui';
import { BoardColumnConfig } from '../domain/board-column.model';

/**
 * BoardPage — page-level container wiring {@link TasksStore} data to the presentational
 * {@link BoardColumns}, and driving the add/edit/open-task modal flows.
 */
@Component({
  selector: 'app-board-page',
  imports: [Button, SearchInput, BoardColumns],
  templateUrl: './board-page.html',
  styleUrl: './board-page.scss',
})
export class BoardPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private tasksStore = inject(TasksStore);
  private contactsStore = inject(ContactsStore);
  private modalService = inject(ModalService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private today = injectToday();

  // ─── STATE ────────────────────────────────────────────────
  searchQuery = signal('');

  private mobileQuery = window.matchMedia('(width <= 1025px)');
  isMobile = signal(this.mobileQuery.matches);

  constructor() {
    const onChange = (e: MediaQueryListEvent) => this.isMobile.set(e.matches);
    this.mobileQuery.addEventListener('change', onChange);
    this.destroyRef.onDestroy(() => this.mobileQuery.removeEventListener('change', onChange));
  }

  // ─── COMPUTED ─────────────────────────────────────────────
  todoTasks = computed(() => this.filterBySearch(this.tasksStore.todoTasks()));
  inProgressTasks = computed(() => this.filterBySearch(this.tasksStore.inProgressTasks()));
  awaitingFeedbackTasks = computed(() =>
    this.filterBySearch(this.tasksStore.awaitingFeedbackTasks()),
  );
  doneTasks = computed(() => this.filterBySearch(this.tasksStore.doneTasks()));

  columns = computed<BoardColumnConfig[]>(() => [
    { title: STATUS_LABELS.todo, status: 'todo', tasks: this.todoTasks(), showAddIcon: true },
    {
      title: STATUS_LABELS.inProgress,
      status: 'inProgress',
      tasks: this.inProgressTasks(),
      showAddIcon: true,
    },
    {
      title: STATUS_LABELS.awaitingFeedback,
      status: 'awaitingFeedback',
      tasks: this.awaitingFeedbackTasks(),
      showAddIcon: true,
    },
    { title: STATUS_LABELS.done, status: 'done', tasks: this.doneTasks(), showAddIcon: false },
  ]);

  // ─── PUBLIC API ───────────────────────────────────────────

  onSearchChange(query: string): void {
    this.searchQuery.set(query);
  }

  /** Opens the add-task form: a dedicated page on mobile, a modal on desktop. */
  onAddTask(status: TaskStatus): void {
    if (this.isMobile()) {
      this.router.navigate(['/', RoutesEnum.ADD_TASK], { queryParams: { status } });
      return;
    }
    this.openTaskFormModal({ status });
  }

  /** Opens the task-detail modal, keeping it in sync with live updates via a computed signal. */
  onTaskOpened(task: Task): void {
    const liveTask = computed(() => this.tasksStore.tasks().find((t) => t.id === task.id) ?? task);
    const modal = this.modalService.open(TaskDetail, {
      inputs: { task },
      syncInputs: { task: liveTask, isSaving: this.tasksStore.isSaving },
      actions: {
        // A task someone else deleted leaves the board; its detail must not stay open.
        subtaskToggled: async ({ taskId, subtasks }: { taskId: string; subtasks: Subtask[] }) => {
          if ((await this.tasksStore.updateSubtasks(taskId, subtasks)) === 'gone') modal.close();
        },
        edit: (t: Task) => this.onEditTask(t),
        delete: async (id: string) => {
          // A second click before the button shows its pending state must not delete twice.
          if (this.tasksStore.isSaving()) return;
          if (!(await this.tasksStore.delete(id))) return;
          await modal.close();
          this.toast.success('Task deleted successfully.');
        },
        closed: () => modal.close(),
      },
    });
  }

  /** Called by drag-and-drop when a task is dropped into a different column. */
  onTaskMoved(event: { taskId: string; newStatus: TaskStatus }): void {
    this.tasksStore.move(event.taskId, event.newStatus);
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private onEditTask(task: Task): void {
    this.openTaskFormModal({ task });
  }

  /**
   * Opens the TaskForm modal in create or edit mode depending on which option is passed. The
   * dialog closes only when the save worked or the task is gone; else the input stays.
   */
  private openTaskFormModal(options: { status?: TaskStatus; task?: Task }): void {
    const { status, task } = options;
    const hasConflict = signal(false);
    const modal = this.modalService.open(TaskForm, {
      inputs: {
        ...(task ? { task, isEdit: true } : { initialStatus: status }),
        contacts: selectableContacts(this.contactsStore.contacts(), task),
        today: this.today(),
        isModal: true,
      },
      syncInputs: { isLoading: this.tasksStore.isSaving, today: this.today, hasConflict },
      actions: {
        save: async (draft: TaskDraft) => {
          if (this.tasksStore.isSaving()) return;
          const outcome = await this.saveTask(draft, task);
          hasConflict.set(outcome === 'conflict');
          if (outcome === 'conflict' || outcome === 'failed') return;
          await modal.close();
          if (outcome === 'saved') {
            this.toast.success(`Task ${task ? 'updated' : 'created'} successfully.`);
          }
        },
        reloadRequested: () => task && this.reopenWithCurrentVersion(task.id, modal),
        cancelled: () => modal.close(),
      },
    });
  }

  private async saveTask(draft: TaskDraft, task?: Task): Promise<UpdateOutcome> {
    if (task) return this.tasksStore.update(task.id, draft, task.version);
    return (await this.tasksStore.add(draft)) ? 'saved' : 'failed';
  }

  /** After a conflict: a new form with the task as it is now, unless the user has left meanwhile. */
  private async reopenWithCurrentVersion(taskId: string, modal: ModalRef): Promise<void> {
    if (this.tasksStore.isSaving()) return;
    const task = await this.tasksStore.refresh(taskId);
    if (!modal.isOpen()) return;
    if (task) this.openTaskFormModal({ task });
    else if (!this.tasksStore.entityMap()[taskId]) await modal.close();
  }

  private matchesSearch(title: string, description: string): boolean {
    const q = this.searchQuery().toLowerCase().trim();
    if (!q) return true;
    return title.toLowerCase().includes(q) || description.toLowerCase().includes(q);
  }

  /** Applies the current search query to a list of tasks, by title/description. */
  private filterBySearch(tasks: Task[]): Task[] {
    return tasks.filter((t) => this.matchesSearch(t.title, t.description));
  }
}
