import { Database } from '@core/supabase/database.types';
import { Invitation, PendingInvitation } from '../domain/invitation.model';
import { Member } from '../domain/member.model';
import { Workspace, WorkspaceRole } from '../domain/workspace.model';

type Tables = Database['public']['Tables'];
export type MembershipRow = Pick<Tables['workspace_members']['Row'], 'role'> & {
  workspace: Pick<Tables['workspaces']['Row'], 'id' | 'name' | 'demo_user_id'>;
};
export type MemberRow = Pick<Tables['workspace_members']['Row'], 'user_id' | 'role'> & {
  contact: Pick<
    Tables['contacts']['Row'],
    'first_name' | 'last_name' | 'email' | 'color' | 'initials'
  > | null;
};
type Functions = Database['public']['Functions'];
export type PendingInvitationRow = Functions['pending_invitations']['Returns'][number];
export type InvitationRow = Functions['my_invitations']['Returns'][number];

/** The casts of `role` are safe: a check constraint refuses any other value. */
export function toWorkspace({ role, workspace }: MembershipRow): Workspace {
  return {
    id: workspace.id,
    name: workspace.name,
    role: role as WorkspaceRole,
    isDemo: workspace.demo_user_id !== null,
  };
}

/** The database gives every member a contact; without one, the member still has to be shown. */
const WITHOUT_CONTACT: NonNullable<MemberRow['contact']> = {
  first_name: 'Member',
  last_name: '',
  email: null,
  color: '#9327FF',
  initials: 'M',
};

export function toMember({ user_id, role, contact }: MemberRow): Member {
  const { first_name, last_name, email, color, initials } = contact ?? WITHOUT_CONTACT;
  return {
    id: user_id,
    role: role as WorkspaceRole,
    firstName: first_name,
    lastName: last_name,
    email,
    color,
    initials,
  };
}

export function toInvitation(row: InvitationRow): Invitation {
  return {
    id: row.id,
    workspaceName: row.workspace_name,
    // The generated type does not know that it is null once the inviter has left.
    inviterName: row.inviter_name ?? '',
    expiresAt: row.expires_at,
  };
}

export function toPendingInvitation(row: PendingInvitationRow): PendingInvitation {
  return { id: row.id, email: row.email, expiresAt: row.expires_at };
}

/** Deleting or handing over the last own workspace answers with a new one, else with no row. */
export function toReplacement(rows: { id: string; name: string }[]): Workspace | null {
  return rows.length > 0 ? { ...rows[0], role: 'owner', isDemo: false } : null;
}
