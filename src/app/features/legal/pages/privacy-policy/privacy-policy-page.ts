import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { AuthService } from '@features/auth';
import { loggedInAwareBackRoute } from '@core/utils/route.utils';
import { BackButton } from '@shared/ui/back-button/back-button';

/** Static privacy-policy page, reachable both from the auth flow and from within the logged-in app. */
@Component({
  selector: 'app-privacy-policy-page',
  imports: [BackButton],
  templateUrl: './privacy-policy-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './privacy-policy-page.scss',
})
export class PrivacyPolicyPage {
  private authService = inject(AuthService);

  backRoute = computed(() => loggedInAwareBackRoute(this.authService));
}
