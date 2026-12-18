import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { LongDatePipe } from '@shared/ui/long-date/long-date-pipe';

/** Summary tile showing the urgent-task count and the nearest upcoming deadline. */
@Component({
  selector: 'app-summary-deadline-tile',
  imports: [LongDatePipe],
  templateUrl: './summary-deadline-tile.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './summary-deadline-tile.scss',
})
export class SummaryDeadlineTile {
  urgentCount = input<number>(0);
  /** A date as `YYYY-MM-DD`. */
  deadline = input<string | null>(null);

  tileClick = output<void>();
}
