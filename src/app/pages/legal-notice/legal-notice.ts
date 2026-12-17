import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { AuthService } from '@core/services/auth.service';
import { loggedInAwareBackRoute } from '@core/utils/route.utils';
import { BackButton } from '@shared/ui/back-button/back-button';

/** Static legal-notice page, reachable both from the auth flow and from within the logged-in app. */
@Component({
  selector: 'app-legal-notice',
  imports: [BackButton],
  templateUrl: './legal-notice.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './legal-notice.scss',
})
export class LegalNotice {
  private authService = inject(AuthService);

  backRoute = computed(() => loggedInAwareBackRoute(this.authService));
}
