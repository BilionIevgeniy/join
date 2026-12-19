// Public API of the workspaces feature (ADR 0009). Not imported by the app config or the routes:
// the store would land in the initial bundle.
export { InvitationsStore } from './data-access/invitations.store';
export { WorkspacesStore } from './data-access/workspaces.store';
export type { Workspace } from './domain/workspace.model';
