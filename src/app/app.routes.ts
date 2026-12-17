import { Routes } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { authGuard, guestGuard } from '@features/auth';

export const routes: Routes = [
  // ─── AUTH ROUTES (no sidebar) ─────────────────────────────
  {
    path: '',
    loadComponent: () => import('./shell/public-layout/public-layout').then((m) => m.PublicLayout),
    children: [
      {
        path: RoutesEnum.LOGIN,
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./features/auth/pages/login/login-page').then((m) => m.LoginPage),
      },
      {
        path: RoutesEnum.SIGNUP,
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./features/auth/pages/signup/signup-page').then((m) => m.SignupPage),
      },
      { path: '', redirectTo: RoutesEnum.LOGIN, pathMatch: 'full' },
    ],
  },

  // ─── MAIN LAYOUT ROUTES (with sidebar) ────────────────────
  // Public pages (privacy, legal, help) — accessible by everyone
  // Protected pages (summary, board, contacts, add-task) — auth guard added later
  {
    path: '',
    loadComponent: () => import('./shell/main-layout/main-layout').then((m) => m.MainLayout),
    children: [
      // Protected — canActivate: [authGuard] added later
      {
        path: RoutesEnum.SUMMARY,
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/summary/pages/summary-page').then((m) => m.SummaryPage),
      },
      {
        path: RoutesEnum.BOARD,
        canActivate: [authGuard],
        loadComponent: () => import('./features/board/pages/board-page').then((m) => m.BoardPage),
      },
      {
        path: RoutesEnum.ADD_TASK,
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/tasks/pages/add-task-page').then((m) => m.AddTaskPage),
      },
      {
        path: RoutesEnum.CONTACTS,
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/contacts/pages/contacts-page').then((m) => m.ContactsPage),
      },

      // Public — accessible without authentication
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
        loadComponent: () =>
          import('./features/legal/pages/help/help-page').then((m) => m.HelpPage),
      },

      { path: '', redirectTo: RoutesEnum.SUMMARY, pathMatch: 'full' },
    ],
  },

  // ─── FALLBACK ─────────────────────────────────────────────
  { path: '**', redirectTo: RoutesEnum.LOGIN },
];
