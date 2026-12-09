import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { AuthService } from '@core/services/auth.service';
import { loggedInAwareBackRoute } from '@core/utils/route.utils';
import { BackButton } from '@shared/back-button/back-button';

/** Static legal-notice page, reachable both from the auth flow and from within the logged-in app. */
@Component({
  selector: 'app-legal-notice',
  standalone: true,
  imports: [BackButton],
  templateUrl: './legal-notice.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './legal-notice.scss',
})
export class LegalNotice {
  private authService = inject(AuthService);

  backRoute = computed(() => loggedInAwareBackRoute(this.authService));
}
