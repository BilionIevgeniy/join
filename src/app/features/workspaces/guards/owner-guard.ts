import { effect, inject, Injector, Signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { WorkspacesStore } from '../data-access/workspaces.store';

/**
 * Opens a page for the owner of the current workspace, and sends everyone else to the board. When
 * the app starts with the address of the page, the memberships are still loading: it waits.
 */
export const ownerGuard: CanActivateFn = () => {
  const workspaces = inject(WorkspacesStore);
  const router = inject(Router);
  const answer = () =>
    workspaces.permissions().canRename || router.createUrlTree(['/', RoutesEnum.BOARD]);
  return workspaces.isReady() ? answer() : whenTrue(workspaces.isReady).then(answer);
};

/** Called in an injection context. */
function whenTrue(condition: Signal<boolean>): Promise<void> {
  const injector = inject(Injector);
  return new Promise((resolve) => {
    // The injector of a guard lives as long as the app, so the effect ends itself.
    const waiting = effect(
      () => {
        if (!condition()) return;
        waiting.destroy();
        resolve();
      },
      { injector },
    );
  });
}
