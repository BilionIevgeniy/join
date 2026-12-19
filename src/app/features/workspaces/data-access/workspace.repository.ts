import { inject, InjectionToken } from '@angular/core';
import { JoinSupabaseClient, SUPABASE } from '@core/supabase/supabase-client';
import { toDataError } from '@core/supabase/to-data-error';
import { Invitation } from '../domain/invitation.model';
import { Member } from '../domain/member.model';
import { Workspace } from '../domain/workspace.model';
import { MemberRow, toInvitation, toMember, toWorkspace } from './workspace.mapper';

/**
 * Reads workspaces, members and invitations, and calls the functions that change them. Every
 * method throws a `DataError` when the request fails, with the code `gone` for an invitation or a
 * membership that has ended.
 */
export class WorkspaceRepository {
  constructor(private readonly client: JoinSupabaseClient) {}

  /** The workspaces of a user, the one they joined first at the top. */
  async loadOfUser(userId: string, signal: AbortSignal): Promise<Workspace[]> {
    const { data, error } = await this.client
      .from('workspace_members')
      .select('role, workspace:workspaces(id, name, demo_user_id)')
      .eq('user_id', userId)
      .order('joined_at')
      .order('workspace_id')
      .abortSignal(signal);
    if (error) throw toDataError(error);
    return data.map(toWorkspace);
  }

  /**
   * The members of a workspace. Their names are read from `contacts` here and not through the
   * contacts feature, which itself depends on workspaces (ADR 0009).
   */
  async loadMembers(workspaceId: string, signal: AbortSignal): Promise<Member[]> {
    const { data, error } = await this.client
      .from('workspace_members')
      .select('user_id, role, contact:contacts(first_name, last_name, email, color, initials)')
      .eq('workspace_id', workspaceId)
      .order('joined_at')
      .order('user_id')
      .abortSignal(signal)
      // The generated type says a list, the API gives the one contact a member has per workspace
      // (supabase/tests/workspace-repository.test.ts).
      .overrideTypes<MemberRow[], { merge: false }>();
    if (error) throw toDataError(error);
    return data.map(toMember);
  }

  /** The open invitations to the signed-in user. */
  async loadInvitations(signal: AbortSignal): Promise<Invitation[]> {
    const { data, error } = await this.client.rpc('my_invitations').abortSignal(signal);
    if (error) throw toDataError(error);
    return data.map(toInvitation);
  }

  /** The answer does not tell whether the address has an account. */
  async invite(workspaceId: string, email: string): Promise<void> {
    const { error } = await this.client.rpc('invite_member', {
      p_workspace_id: workspaceId,
      p_email: email,
    });
    if (error) throw toDataError(error);
  }

  /** @returns The id of the workspace the user is a member of now. */
  async accept(invitationId: string): Promise<string> {
    const { data, error } = await this.client.rpc('accept_invitation', { p_id: invitationId });
    if (error) throw toDataError(error);
    return data;
  }

  async decline(invitationId: string): Promise<void> {
    const { error } = await this.client.rpc('decline_invitation', { p_id: invitationId });
    if (error) throw toDataError(error);
  }

  async leave(workspaceId: string): Promise<void> {
    const { error } = await this.client.rpc('leave_workspace', { p_workspace_id: workspaceId });
    if (error) throw toDataError(error);
  }

  async removeMember(workspaceId: string, userId: string): Promise<void> {
    const { error } = await this.client.rpc('remove_member', {
      p_workspace_id: workspaceId,
      p_user_id: userId,
    });
    if (error) throw toDataError(error);
  }
}

export const WORKSPACE_REPOSITORY = new InjectionToken<WorkspaceRepository>(
  'WORKSPACE_REPOSITORY',
  { providedIn: 'root', factory: () => new WorkspaceRepository(inject(SUPABASE)) },
);
