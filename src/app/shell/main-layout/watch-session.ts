import { effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { returnUrlParams } from '@core/navigation/return-url';
import { RoutesEnum } from '@core/navigation/route-paths';
import { AuthStore } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';

/**
 * Opens the login once nobody is signed in any more, whoever ended the session: the menu, another
 * tab, or the server. The only place that does, and it says why when the login is there. A session
 * that ended elsewhere leads back to the open page. Called in an injection context.
 * @param onStranded - The login page could not be loaded (offline, in a tab that never showed it).
 */
export function watchSession(onStranded: () => void): void {
  const auth = inject(AuthStore);
  const router = inject(Router);
  const toast = inject(ToastService);

  const openLogin = async () => {
    const end = auth.sessionEnd();
    const queryParams = end === 'elsewhere' ? returnUrlParams(router.url) : {};
    try {
      await router.navigate(['/', RoutesEnum.LOGIN], { queryParams });
    } catch {
      onStranded();
    }
    if (end === 'everywhere') toast.success('You have been signed out.');
    if (end === 'this-device') toast.success('You have been signed out on this device.');
    if (end === 'elsewhere') toast.error('Your session has ended. Please log in again.');
  };

  effect(() => {
    if (!auth.isLoggedIn()) untracked(() => void openLogin());
  });
}
