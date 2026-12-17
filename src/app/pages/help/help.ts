import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { APP_CONFIG } from '@core/config/app-config';
import { BackButton } from '@shared/ui/back-button/back-button';

/** Static help/documentation page. */
@Component({
  selector: 'app-help',
  imports: [BackButton],
  templateUrl: './help.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './help.scss',
})
export class Help {
  /** The deployed commit (or `local`), so a bug report can name the version it saw. */
  protected readonly version = inject(APP_CONFIG).version;
}
