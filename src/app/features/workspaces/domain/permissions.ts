import { Workspace } from './workspace.model';

export interface Permissions {
  canInvite: boolean;
  canRemoveMembers: boolean;
  canLeave: boolean;
}

/**
 * What the user may do in a workspace. The app hides what is not allowed; the functions in the
 * database decide, by the same rules (supabase/tests/invitations.test.ts). The owner cannot leave
 * until feature 29 (context/features/plan/29.workspace-management.md).
 */
export function permissionsFor(workspace: Pick<Workspace, 'role' | 'isDemo'> | null): Permissions {
  const isOwner = workspace?.role === 'owner';
  const isTeam = isOwner && !workspace.isDemo;
  return { canInvite: isTeam, canRemoveMembers: isTeam, canLeave: workspace?.role === 'member' };
}
