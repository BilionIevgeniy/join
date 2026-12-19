import { WorkspaceRole } from './workspace.model';

/** A member of the current workspace, shown with the name of their contact there. */
export interface Member {
  /** The account id. */
  id: string;
  role: WorkspaceRole;
  firstName: string;
  lastName: string;
  /** `null` only for a demo visitor. */
  email: string | null;
  color: string;
  initials: string;
}
