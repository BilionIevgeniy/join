import { RoutesEnum } from '@core/navigation/route-paths';
import { createAuthGuard } from './create-auth-guard';

/** Blocks access to guest-only routes (login/signup) for logged-in users, redirecting to summary. */
export const guestGuard = createAuthGuard(
  (authService) => !authService.isLoggedIn(),
  RoutesEnum.SUMMARY,
);
