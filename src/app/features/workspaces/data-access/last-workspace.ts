const keyOf = (userId: string) => `join.workspace.${userId}`;

/** The workspace a user had open last in this browser; per user, as a browser can be shared. */
export function readLastWorkspace(userId: string): string | null {
  try {
    return localStorage.getItem(keyOf(userId));
  } catch {
    return null;
  }
}

/** Without storage (blocked by the browser) the choice lasts until the tab closes. */
export function saveLastWorkspace(userId: string, workspaceId: string): void {
  try {
    localStorage.setItem(keyOf(userId), workspaceId);
  } catch {
    return;
  }
}
