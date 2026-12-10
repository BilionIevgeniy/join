import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';

/** Generic stat tile on the Summary page — icon, count and label, sized as `half` or `third` of the row. */
@Component({
  selector: 'app-summary-tile',
  imports: [],
  templateUrl: './summary-tile.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './summary-tile.scss',
})
export class SummaryTile {
  icon = input<string>('');
  count = input<number>(0);
  label = input<string>('');
  size = input<'half' | 'third'>('half');

  tileClick = output<void>();
}
