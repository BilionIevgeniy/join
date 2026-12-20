import { RETURN_URL, safeReturnUrl } from '@core/navigation/return-url';
import { createAuthGuard } from './create-auth-guard';

/** Keeps logged-in users out of the login and the sign-up: they go where the login would lead. */
export const guestGuard = createAuthGuard(
  (authStore) => !authStore.isLoggedIn(),
  (router, route) => router.parseUrl(safeReturnUrl(route.queryParamMap.get(RETURN_URL))),
);
