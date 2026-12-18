import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthStore } from '@features/auth';
import { TasksStore } from '@features/tasks';
import { RoutesEnum } from '@core/navigation/route-paths';
import { CLOCK } from '@core/time/clock';
import { SummaryDashboard } from '../ui/summary-dashboard/summary-dashboard';

/** SummaryPage — page-level container wiring auth/task data into the presentational summary view. */
@Component({
  selector: 'app-summary-page',
  imports: [SummaryDashboard],
  templateUrl: './summary-page.html',
  styleUrl: './summary-page.scss',
})
export class SummaryPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private authStore = inject(AuthStore);
  private tasksStore = inject(TasksStore);
  private router = inject(Router);

  // ─── COMPUTED ─────────────────────────────────────────────
  // Computed once per page load, based on the time the user opened Summary
  greeting = ((hour = inject(CLOCK)().getHours()) => {
    if (hour >= 5 && hour < 12) return 'Good morning';
    if (hour >= 12 && hour < 19) return 'Good afternoon';
    return 'Good night';
  })();

  userName = computed(() => {
    const user = this.authStore.currentUser();
    return user ? `${user.firstName} ${user.lastName}`.trim() : '';
  });

  todoCount = this.tasksStore.todoCount;
  doneCount = this.tasksStore.doneCount;
  urgentCount = this.tasksStore.urgentCount;
  boardCount = this.tasksStore.totalCount;
  inProgressCount = this.tasksStore.inProgressCount;
  awaitingCount = this.tasksStore.awaitingCount;

  deadline = this.tasksStore.upcomingDeadline;

  // ─── PUBLIC API ───────────────────────────────────────────

  goToBoard(): void {
    this.router.navigate(['/', RoutesEnum.BOARD]);
  }
}
