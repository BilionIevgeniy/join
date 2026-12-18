import { Component, inject } from '@angular/core';
import { APP_CONFIG } from '@core/config/app-config';
import { BackButton } from '@shared/ui/back-button/back-button';

/** Static help/documentation page. */
@Component({
  selector: 'app-help-page',
  imports: [BackButton],
  templateUrl: './help-page.html',
  styleUrl: './help-page.scss',
})
export class HelpPage {
  /** The deployed commit (or `local`), so a bug report can name the version it saw. */
  protected readonly version = inject(APP_CONFIG).version;
}
