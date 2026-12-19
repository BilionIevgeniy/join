export type WorkspaceRole = 'owner' | 'member';

/** A workspace the signed-in user is a member of. */
export interface Workspace {
  id: string;
  name: string;
  /** The role of the signed-in user in it. */
  role: WorkspaceRole;
  /** The private board of a demo visitor: nobody can be invited to it. */
  isDemo: boolean;
}
