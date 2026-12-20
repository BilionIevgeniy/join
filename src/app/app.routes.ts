import { Routes } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { authGuard, guestGuard } from '@features/auth';

/** The guard comes with the workspace store, which must stay out of the initial bundle. */
async function workspaceRoutes(): Promise<Routes> {
  const { ownerGuard } = await import('@features/workspaces');
  return [
    {
      path: '',
      canActivate: [ownerGuard],
      loadComponent: () =>
        import('./features/workspaces/pages/workspace-settings-page').then(
          (m) => m.WorkspaceSettingsPage,
        ),
    },
  ];
}

export const routes: Routes = [
  // ─── PUBLIC PAGES (no sidebar, no data loads) ─────────────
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
      { path: '', redirectTo: RoutesEnum.LOGIN, pathMatch: 'full' },
    ],
  },

  // ─── SIGNED-IN PAGES (sidebar, header, data loads) ────────
  {
    path: '',
    loadComponent: () => import('./shell/main-layout/main-layout').then((m) => m.MainLayout),
    children: [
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
      {
        path: RoutesEnum.MEMBERS,
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/workspaces/pages/members-page').then((m) => m.MembersPage),
      },
      {
        path: RoutesEnum.WORKSPACE,
        canActivate: [authGuard],
        loadChildren: workspaceRoutes,
      },
    ],
  },

  // ─── FALLBACK ─────────────────────────────────────────────
  { path: '**', redirectTo: RoutesEnum.LOGIN },
];
