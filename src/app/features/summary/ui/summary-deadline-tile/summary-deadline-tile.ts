import { Component, input, output } from '@angular/core';
import { LongDatePipe } from '@shared/ui/long-date/long-date-pipe';

/** Summary tile showing the urgent-task count and the nearest upcoming deadline. */
@Component({
  selector: 'app-summary-deadline-tile',
  imports: [LongDatePipe],
  templateUrl: './summary-deadline-tile.html',
  styleUrl: './summary-deadline-tile.scss',
})
export class SummaryDeadlineTile {
  urgentCount = input<number>(0);
  /** A date as `YYYY-MM-DD`. */
  deadline = input<string | null>(null);

  tileClick = output<void>();
}
