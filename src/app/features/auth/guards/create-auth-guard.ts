import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthStore } from '../data-access/auth.store';
import { RoutesEnum } from '@core/navigation/route-paths';

/**
 * Builds a `CanActivateFn` that allows navigation when `condition` is true,
 * redirecting to `redirectTo` otherwise. Shared by {@link authGuard} and
 * {@link guestGuard}, which only differ in the condition and redirect target.
 */
export function createAuthGuard(
  condition: (authStore: AuthStore) => boolean,
  redirectTo: RoutesEnum,
): CanActivateFn {
  return () => {
    const authStore = inject(AuthStore);
    const router = inject(Router);
    return condition(authStore) ? true : router.createUrlTree([redirectTo]);
  };
}
