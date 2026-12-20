import { Routes } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { authGuard } from '@features/auth';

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

/** The pages inside the main layout. In a chunk of their own: the login needs none of it. */
export const signedInRoutes: Routes = [
  {
    path: RoutesEnum.SUMMARY,
    canActivate: [authGuard],
    loadComponent: () => import('./features/summary/pages/summary-page').then((m) => m.SummaryPage),
  },
  {
    path: RoutesEnum.BOARD,
    canActivate: [authGuard],
    loadComponent: () => import('./features/board/pages/board-page').then((m) => m.BoardPage),
  },
  {
    path: RoutesEnum.ADD_TASK,
    canActivate: [authGuard],
    loadComponent: () => import('./features/tasks/pages/add-task-page').then((m) => m.AddTaskPage),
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
];
