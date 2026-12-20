import { Type } from '@angular/core';
import type { NewWorkspaceDialog } from './new-workspace-dialog';

/** Loads the dialog when it is needed: the header shows on every page, and few open it. */
export function loadNewWorkspaceDialog(): Promise<Type<NewWorkspaceDialog>> {
  return import('./new-workspace-dialog').then((m) => m.NewWorkspaceDialog);
}
