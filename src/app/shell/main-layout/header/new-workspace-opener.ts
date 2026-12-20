import { inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { WorkspaceSettingsStore } from '@features/workspaces';
import { loadNewWorkspaceDialog } from '@features/workspaces/ui';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';

/**
 * Makes the action of "New workspace": it opens the dialog, and then the board of the workspace.
 * Called in an injection context.
 */
export function newWorkspaceOpener(): () => Promise<void> {
  const settings = inject(WorkspaceSettingsStore);
  const modalService = inject(ModalService);
  const toast = inject(ToastService);
  const router = inject(Router);

  return async () => {
    const refusal = signal<string | null>(null);
    const dialog = await loadNewWorkspaceDialog().catch(() => null);
    if (!dialog) return toast.error('The dialog could not be loaded. Check your connection.');
    const modal = modalService.open(dialog, {
      syncInputs: { isSaving: settings.isSaving, refusal },
      actions: {
        created: async (name: string) => {
          if (settings.isSaving()) return;
          refusal.set(null);
          const outcome = await settings.create(name);
          if (!outcome.isSaved) {
            refusal.set(outcome.message);
            // A click beside the dialog has closed it meanwhile.
            if (!modal.isOpen() && outcome.message) toast.error(outcome.message);
            return;
          }
          await modal.close();
          await router.navigate(['/', RoutesEnum.BOARD]);
          toast.success(`${name} is ready.`);
        },
        edited: () => refusal.set(null),
        cancelled: () => modal.close(),
      },
    });
  };
}
