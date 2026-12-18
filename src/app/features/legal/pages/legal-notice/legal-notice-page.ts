import { Component } from '@angular/core';
import { BackButton } from '@shared/ui/back-button/back-button';

/** Static legal-notice page, reachable both from the auth flow and from within the logged-in app. */
@Component({
  selector: 'app-legal-notice-page',
  imports: [BackButton],
  templateUrl: './legal-notice-page.html',
  styleUrl: './legal-notice-page.scss',
})
export class LegalNoticePage {}
