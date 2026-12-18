import { Component, DestroyRef, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { ToastService } from '@shared/ui/toast/toast.service';
import { RoutesEnum } from '@core/navigation/route-paths';
import { injectToday } from '@core/time/inject-today';
import { TaskService } from '../data-access/task.service';
import { ContactService } from '@features/contacts';
import { ALL_TASK_STATUSES, TaskDraft, TaskStatus } from '../domain/task.model';
import { TaskForm } from '../ui';

/** AddTaskPage — mobile-only standalone route wrapping {@link TaskForm} (desktop uses the modal). */
@Component({
  selector: 'app-add-task-page',
  imports: [TaskForm],
  templateUrl: './add-task-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './add-task-page.scss',
})
export class AddTaskPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private taskService = inject(TaskService);
  private contactService = inject(ContactService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  // ─── COMPUTED ─────────────────────────────────────────────
  isSaving = this.taskService.isSaving;
  today = injectToday();
  contacts = this.contactService.contacts;

  initialStatus = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => {
        const s = params.get('status') as TaskStatus | null;
        return s && ALL_TASK_STATUSES.includes(s) ? s : 'todo';
      }),
    ),
    { initialValue: 'todo' as TaskStatus },
  );

  // ─── PUBLIC API ───────────────────────────────────────────

  /** After an error the page and its input stay, so the user can try again. */
  async onSave(draft: TaskDraft): Promise<void> {
    if (this.isSaving()) return;
    if (!(await this.taskService.addTask(draft))) return;
    // The user may have moved on while the request ran, even to a new Add Task page:
    // a late answer must not take them away from it.
    if (!this.destroyRef.destroyed) await this.router.navigate(['/', RoutesEnum.BOARD]);
    this.toast.success('Task created successfully.');
  }
}
