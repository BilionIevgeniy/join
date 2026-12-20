import { Routes } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';

/** The two layouts. Their pages are in chunks of their own. */
export const routes: Routes = [
  // ─── PUBLIC PAGES (no sidebar, no data loads) ─────────────
  {
    path: '',
    loadComponent: () => import('./shell/public-layout/public-layout').then((m) => m.PublicLayout),
    loadChildren: () => import('./public.routes').then((m) => m.publicRoutes),
  },

  // ─── SIGNED-IN PAGES (sidebar, header, data loads) ────────
  {
    path: '',
    loadComponent: () => import('./shell/main-layout/main-layout').then((m) => m.MainLayout),
    loadChildren: () => import('./signed-in.routes').then((m) => m.signedInRoutes),
  },

  // ─── FALLBACK ─────────────────────────────────────────────
  { path: '**', redirectTo: RoutesEnum.LOGIN },
];
