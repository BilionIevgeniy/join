import { Workspace } from './workspace.model';

export interface Permissions {
  canInvite: boolean;
  canRemoveMembers: boolean;
  canLeave: boolean;
  canRename: boolean;
  canDelete: boolean;
  canTransfer: boolean;
}

/**
 * What the user may do in a workspace. The app hides what is not allowed; the functions in the
 * database decide, by the same rules (supabase/tests/invitations.test.ts and
 * workspace-management.test.ts). An owner hands the workspace over before they can leave.
 */
export function permissionsFor(workspace: Pick<Workspace, 'role' | 'isDemo'> | null): Permissions {
  const isOwner = workspace?.role === 'owner';
  const isTeam = isOwner && !workspace.isDemo;
  return {
    canInvite: isTeam,
    canRemoveMembers: isTeam,
    canLeave: workspace?.role === 'member',
    canRename: isTeam,
    canDelete: isTeam,
    canTransfer: isTeam,
  };
}
