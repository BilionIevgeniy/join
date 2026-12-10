import { Component, ChangeDetectionStrategy } from '@angular/core';
import { BackButton } from '@shared/back-button/back-button';

/** Static help/documentation page. */
@Component({
  selector: 'app-help',
  imports: [BackButton],
  templateUrl: './help.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './help.scss',
})
export class Help {}
