import { DatePipe } from '@angular/common';
import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';

/** Summary tile showing the urgent-task count and the nearest upcoming deadline. */
@Component({
  selector: 'app-summary-deadline-tile',
  imports: [DatePipe],
  templateUrl: './summary-deadline-tile.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './summary-deadline-tile.scss',
})
export class SummaryDeadlineTile {
  urgentCount = input<number>(0);
  /** A date as `YYYY-MM-DD`; the date pipe reads it as a local date, so no zone shifts the day. */
  deadline = input<string | null>(null);

  tileClick = output<void>();
}
