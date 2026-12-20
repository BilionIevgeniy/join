import { inject } from '@angular/core';
import { signalStore, withMethods, withProps } from '@ngrx/signals';
import { UserWrite, withUserWrites } from '@features/auth';
import { logUnexpected } from '@shared/util/log-unexpected';
import { Workspace } from '../domain/workspace.model';
import { workspaceErrorMessage } from '../domain/workspace-error-message';
import { WORKSPACE_REPOSITORY } from './workspace.repository';
import { WorkspacesStore } from './workspaces.store';

/** How a change ended; the form or dialog shows the message of a refusal. */
export type SettingsOutcome =
  | {
      isSaved: true;
      /** The new workspace of a user who has given up the last one they owned. */
      replacement: Workspace | null;
    }
  | { isSaved: false; message: string | null };

type Change = Pick<UserWrite<Workspace | null>, 'write' | 'onSaved'> & { onFailed?: () => void };

/**
 * Creates workspaces, and renames, hands over and deletes the current one. Its answers count for
 * the user and not for the open workspace: a deletion changes that itself, and after a switch
 * the list still needs the new name.
 */
export const WorkspaceSettingsStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(WORKSPACE_REPOSITORY),
    _workspaces: inject(WorkspacesStore),
  })),
  withUserWrites(),
  withMethods(({ _save }) => ({
    /** Runs a change; a refusal becomes `failure`, or the message for its reason. */
    async _change(operation: string, failure: string, change: Change): Promise<SettingsOutcome> {
      let outcome: SettingsOutcome = { isSaved: false, message: null };
      await _save({
        write: change.write,
        onSaved: (replacement) => {
          change.onSaved(replacement);
          outcome = { isSaved: true, replacement };
        },
        onError: (err) => {
          change.onFailed?.();
          logUnexpected(operation, err);
          outcome = { isSaved: false, message: workspaceErrorMessage(err, failure) };
        },
      });
      return outcome;
    },
  })),
  withMethods(({ _change, _repository, _workspaces }) => ({
    /** Creates a workspace and opens it. */
    create(name: string): Promise<SettingsOutcome> {
      let id: string;
      return _change('create workspace', 'The workspace was not created. Try again.', {
        write: async () => {
          id = await _repository.create(name);
          return null;
        },
        onSaved: () => _workspaces.enter({ id, name, role: 'owner', isDemo: false }),
      });
    },

    rename(name: string): Promise<SettingsOutcome> {
      const id = _workspaces.requireCurrentId();
      return _change('rename workspace', 'The name was not saved. Try again.', {
        write: () => _repository.rename(id, name).then(() => null),
        onSaved: () => {
          const workspace = _workspaces.entityMap()[id];
          if (workspace) _workspaces.put({ ...workspace, name });
        },
      });
    },
  })),
  withMethods(({ _change, _repository, _workspaces }) => ({
    /** Makes another member the owner. The user stays as a member. */
    transfer(userId: string): Promise<SettingsOutcome> {
      const id = _workspaces.requireCurrentId();
      return _change('transfer ownership', 'The workspace was not handed over. Try again.', {
        write: () => _repository.transfer(id, userId),
        onSaved: (replacement) => {
          if (replacement) _workspaces.put(replacement);
          const workspace = _workspaces.entityMap()[id];
          if (workspace) _workspaces.put({ ...workspace, role: 'member' });
        },
      });
    },

    /** Deletes the current workspace with everything in it, and opens another one. */
    delete(): Promise<SettingsOutcome> {
      const id = _workspaces.requireCurrentId();
      _workspaces.expectEnding(id, 'deleted');
      return _change('delete workspace', 'The workspace was not deleted. Try again.', {
        write: () => _repository.delete(id),
        onSaved: (replacement) => {
          if (replacement) _workspaces.put(replacement);
          _workspaces.end(id);
        },
        onFailed: () => _workspaces.cancelEnding(id),
      });
    },
  })),
);
