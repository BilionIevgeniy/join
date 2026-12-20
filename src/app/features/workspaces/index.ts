// Public API of the workspaces feature (ADR 0009). The app config never imports it, and the routes
// only with `import()`: the store would land in the initial bundle.
export { InvitationsStore } from './data-access/invitations.store';
export { WorkspaceSettingsStore } from './data-access/workspace-settings.store';
export { WorkspacesStore } from './data-access/workspaces.store';
export type { Workspace } from './domain/workspace.model';
export { ownerGuard } from './guards/owner-guard';
