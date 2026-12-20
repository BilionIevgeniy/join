import { returnUrlParams } from '@core/navigation/return-url';
import { RoutesEnum } from '@core/navigation/route-paths';
import { createAuthGuard } from './create-auth-guard';

/** Sends logged-out users to the login, which leads them back to the page they asked for. */
export const authGuard = createAuthGuard(
  (authStore) => authStore.isLoggedIn(),
  (router, _route, url) =>
    router.createUrlTree([RoutesEnum.LOGIN], { queryParams: returnUrlParams(url) }),
);
