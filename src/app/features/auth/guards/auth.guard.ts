import { RoutesEnum } from '@core/navigation/route-paths';
import { createAuthGuard } from './create-auth-guard';

/** Blocks access to authenticated routes for logged-out users, redirecting to login. */
export const authGuard = createAuthGuard(
  (authService) => authService.isLoggedIn(),
  RoutesEnum.LOGIN,
);
