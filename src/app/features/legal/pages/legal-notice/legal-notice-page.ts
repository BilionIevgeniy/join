import { Component, ChangeDetectionStrategy } from '@angular/core';
import { BackButton } from '@shared/ui/back-button/back-button';

/** Static legal-notice page, reachable both from the auth flow and from within the logged-in app. */
@Component({
  selector: 'app-legal-notice-page',
  imports: [BackButton],
  templateUrl: './legal-notice-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './legal-notice-page.scss',
})
export class LegalNoticePage {}
