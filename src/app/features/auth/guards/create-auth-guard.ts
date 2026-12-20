import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthStore } from '../data-access/auth.store';

/**
 * Builds a `CanActivateFn` that allows navigation when `condition` is true, and goes to the page
 * `redirect` names otherwise. Shared by {@link authGuard} and {@link guestGuard}.
 * @param redirect - Gets the route and the URL the user asked for.
 */
export function createAuthGuard(
  condition: (authStore: AuthStore) => boolean,
  redirect: (router: Router, route: ActivatedRouteSnapshot, url: string) => UrlTree,
): CanActivateFn {
  return (route, state) =>
    condition(inject(AuthStore)) ? true : redirect(inject(Router), route, state.url);
}
