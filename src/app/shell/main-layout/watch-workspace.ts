import { effect, inject, untracked } from '@angular/core';
import { AuthStore } from '@features/auth';
import { Workspace, WorkspacesStore } from '@features/workspaces';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';

/**
 * Follows a change of the workspace under the open page: a dialog of the old one goes, and when
 * the user is no longer a member there, they read why the page has changed. Row level security
 * answers a removed member with empty lists, not with an error. Called in an injection context.
 * @param onLost - Runs when the workspace is gone, and with it the button that had the focus.
 */
export function watchWorkspace(onLost: () => void): void {
  const workspaces = inject(WorkspacesStore);
  const auth = inject(AuthStore);
  const modal = inject(ModalService);
  const toast = inject(ToastService);
  let last: { userId: string | null; workspace: Workspace } | null = null;

  effect(() => {
    workspaces.contextKey();
    // For its name, which the messages below say: the key stays when the workspace is renamed.
    workspaces.current();
    untracked(() => {
      const workspace = workspaces.current();
      const userId = auth.currentUserId();
      const previous = last;
      last = workspace && { userId, workspace };
      if (!previous || !workspace || previous.workspace.id === workspace.id) return;
      modal.dismiss();
      const { id, name } = previous.workspace;
      if (previous.userId !== userId || workspaces.entityMap()[id]) return;
      onLost();
      const ending = workspaces.takeEnding(id);
      if (ending === 'left') toast.success(`You have left ${name}.`);
      else if (ending === 'deleted') toast.success(`${name} has been deleted.`);
      // The database does not tell a former member which of the two it was.
      else
        toast.error(`You no longer have access to ${name}. It was deleted, or you were removed.`);
    });
  });
}
