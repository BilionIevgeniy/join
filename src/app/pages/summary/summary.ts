import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@core/services/auth.service';
import { TaskService } from '@core/services/task.service';
import { RoutesEnum } from '@core/navigation/route-paths';
import { Summary as SummaryComponent } from '@components/summary/summary';

/** Summary — page-level container wiring auth/task data into the presentational summary view. */
@Component({
  selector: 'app-summary-page',
  imports: [SummaryComponent],
  templateUrl: './summary.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './summary.scss',
})
export class Summary {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private authService = inject(AuthService);
  private taskService = inject(TaskService);
  private router = inject(Router);

  // ─── COMPUTED ─────────────────────────────────────────────
  // Computed once per page load, based on the time the user opened Summary
  greeting = ((hour = new Date().getHours()) => {
    if (hour >= 5 && hour < 12) return 'Good morning';
    if (hour >= 12 && hour < 19) return 'Good afternoon';
    return 'Good night';
  })();

  userName = computed(() => {
    const user = this.authService.currentUser();
    return user ? `${user.first_name} ${user.last_name}`.trim() : '';
  });

  todoCount = this.taskService.todoCount;
  doneCount = this.taskService.doneCount;
  urgentCount = this.taskService.urgentCount;
  boardCount = this.taskService.totalTasks;
  inProgressCount = this.taskService.inProgressCount;
  awaitingCount = this.taskService.awaitingCount;

  deadlineLabel = computed(() => {
    const dueDate = this.taskService.upcomingDeadline();
    if (!dueDate) return null;
    return new Date(dueDate).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  });

  // ─── PUBLIC API ───────────────────────────────────────────

  goToBoard(): void {
    this.router.navigate(['/', RoutesEnum.BOARD]);
  }
}
