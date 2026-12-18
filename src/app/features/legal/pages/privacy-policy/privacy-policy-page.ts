import { Component } from '@angular/core';
import { BackButton } from '@shared/ui/back-button/back-button';

/** Static privacy-policy page, reachable both from the auth flow and from within the logged-in app. */
@Component({
  selector: 'app-privacy-policy-page',
  imports: [BackButton],
  templateUrl: './privacy-policy-page.html',
  styleUrl: './privacy-policy-page.scss',
})
export class PrivacyPolicyPage {}
