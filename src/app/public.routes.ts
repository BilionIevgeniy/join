import { Routes } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { guestGuard } from '@features/auth';

/** The pages inside the public layout. The router looks here first, so this stays small. */
export const publicRoutes: Routes = [
  {
    path: RoutesEnum.LOGIN,
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/pages/login/login-page').then((m) => m.LoginPage),
  },
  {
    path: RoutesEnum.SIGNUP,
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/pages/signup/signup-page').then((m) => m.SignupPage),
  },
  // No guard: an account from before may set a new password while it is signed in.
  {
    path: RoutesEnum.CHECK_INBOX,
    loadComponent: () =>
      import('./features/auth/pages/check-inbox/check-inbox-page').then((m) => m.CheckInboxPage),
  },
  {
    path: RoutesEnum.CONFIRM_EMAIL,
    loadComponent: () =>
      import('./features/auth/pages/confirm-email/confirm-email-page').then(
        (m) => m.ConfirmEmailPage,
      ),
  },
  {
    path: RoutesEnum.FORGOT_PASSWORD,
    loadComponent: () =>
      import('./features/auth/pages/forgot-password/forgot-password-page').then(
        (m) => m.ForgotPasswordPage,
      ),
  },
  {
    path: RoutesEnum.RESET_PASSWORD,
    loadComponent: () =>
      import('./features/auth/pages/reset-password/reset-password-page').then(
        (m) => m.ResetPasswordPage,
      ),
  },
  {
    path: RoutesEnum.PRIVACY_POLICY,
    loadComponent: () =>
      import('./features/legal/pages/privacy-policy/privacy-policy-page').then(
        (m) => m.PrivacyPolicyPage,
      ),
  },
  {
    path: RoutesEnum.LEGAL_NOTICE,
    loadComponent: () =>
      import('./features/legal/pages/legal-notice/legal-notice-page').then(
        (m) => m.LegalNoticePage,
      ),
  },
  {
    path: RoutesEnum.HELP,
    loadComponent: () => import('./features/legal/pages/help/help-page').then((m) => m.HelpPage),
  },
  { path: '', redirectTo: RoutesEnum.LOGIN, pathMatch: 'full' },
];
