import {
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router } from '@angular/router';
import { TaskDraft, STATUS_LABELS, Subtask, Task, TaskService, TaskStatus } from '@features/tasks';
import { ContactService } from '@features/contacts';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { RoutesEnum } from '@core/navigation/route-paths';
import { injectToday } from '@core/time/inject-today';
import { Button } from '@shared/ui/button/button';
import { SearchInput } from '@shared/ui/search-input/search-input';
import { BoardColumns } from '../ui/board-columns/board-columns';
import { TaskForm, TaskDetail } from '@features/tasks/ui';
import { BoardColumnConfig } from '../domain/board-column.model';

/**
 * BoardPage — page-level container wiring {@link TaskService} data to the presentational
 * {@link BoardColumns}, and driving the add/edit/open-task modal flows.
 */
@Component({
  selector: 'app-board-page',
  imports: [Button, SearchInput, BoardColumns],
  templateUrl: './board-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './board-page.scss',
})
export class BoardPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private taskService = inject(TaskService);
  private contactService = inject(ContactService);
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
  todoTasks = computed(() => this.filterBySearch(this.taskService.todoTasks()));
  inProgressTasks = computed(() => this.filterBySearch(this.taskService.inProgressTasks()));
  awaitingFeedbackTasks = computed(() =>
    this.filterBySearch(this.taskService.awaitingFeedbackTasks()),
  );
  doneTasks = computed(() => this.filterBySearch(this.taskService.doneTasks()));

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
    const liveTask = computed(() => this.taskService.tasks().find((t) => t.id === task.id) ?? task);
    const modal = this.modalService.open(TaskDetail, {
      inputs: { task },
      syncInputs: { task: liveTask, isSaving: this.taskService.isSaving },
      actions: {
        // A task someone else deleted leaves the board; its detail must not stay open.
        subtaskToggled: async ({ taskId, subtasks }: { taskId: string; subtasks: Subtask[] }) => {
          if ((await this.taskService.updateSubtasks(taskId, subtasks)) === 'gone') modal.close();
        },
        edit: (t: Task) => this.onEditTask(t),
        delete: async (id: string) => {
          // A second click before the button shows its pending state must not delete twice.
          if (this.taskService.isSaving()) return;
          if (!(await this.taskService.deleteTask(id))) return;
          await modal.close();
          this.toast.success('Task deleted successfully.');
        },
        closed: () => modal.close(),
      },
    });
  }

  /** Called by drag-and-drop when a task is dropped into a different column. */
  onTaskMoved(event: { taskId: string; newStatus: TaskStatus }): void {
    this.taskService.moveTask(event.taskId, event.newStatus);
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private onEditTask(task: Task): void {
    this.openTaskFormModal({ task });
  }

  /**
   * Opens the TaskForm modal in create or edit mode depending on which
   * option is passed, wiring the correct save handler (addTask vs updateTask) for each.
   */
  private openTaskFormModal(options: { status?: TaskStatus; task?: Task }): void {
    const { status, task } = options;
    const modal = this.modalService.open(TaskForm, {
      inputs: {
        ...(task ? { task, isEdit: true } : { initialStatus: status }),
        contacts: this.contactService.contacts(),
        today: this.today(),
        isModal: true,
      },
      syncInputs: { isLoading: this.taskService.isSaving, today: this.today },
      actions: {
        // The dialog closes only when the save worked; after an error the input stays to retry.
        save: async (draft: TaskDraft) => {
          if (this.taskService.isSaving()) return;
          const saved = await (task
            ? this.taskService.updateTask(task.id, draft)
            : this.taskService.addTask(draft));
          const isGone = !!task && !this.taskService.hasTask(task.id);
          if (!saved && !isGone) return;
          await modal.close();
          if (saved) this.toast.success(`Task ${task ? 'updated' : 'created'} successfully.`);
        },
        cancelled: () => modal.close(),
      },
    });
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
