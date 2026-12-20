/** An open invitation to the signed-in user: all they may know before they accept. */
export interface Invitation {
  id: string;
  workspaceName: string;
  /** Empty when the inviter has left the workspace. */
  inviterName: string;
  /** An ISO timestamp. */
  expiresAt: string;
}

/** An open invitation as the owner of the workspace sees it. */
export interface PendingInvitation {
  id: string;
  email: string;
  /** An ISO timestamp. */
  expiresAt: string;
}
