import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { TaskService } from '@core/services/task.service';
import { ContactService } from '@core/services/contact.service';
import { ALL_TASK_STATUSES, CreateTaskDto, TaskStatus } from '@core/models/task.model';
import { AddTaskComponent } from '@components/add-task/add-task';

/** AddTaskPage — mobile-only standalone route wrapping {@link AddTaskComponent} (desktop uses the modal). */
@Component({
  selector: 'app-add-task',
  imports: [AddTaskComponent],
  templateUrl: './add-task.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './add-task.scss',
})
export class AddTaskPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private taskService = inject(TaskService);
  private contactService = inject(ContactService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoading = this.taskService.isLoading;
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

  async onSave(dto: CreateTaskDto): Promise<void> {
    const result = await this.taskService.addTask(dto);
    if (result) this.router.navigate(['/board']);
  }
}
