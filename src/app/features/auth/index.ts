// Public API of the auth feature. No pages here: app.config.ts imports this file at startup, and
// a page exported here would land in the initial bundle (ADR 0009).
export { AuthStore } from './data-access/auth.store';
export type { UserWrite } from './data-access/with-user-writes';
export { withUserWrites } from './data-access/with-user-writes';
export type { CurrentUser } from './domain/current-user.model';
export { GREETING_INTRO_SESSION_KEY } from './domain/session-keys';
export { authGuard } from './guards/auth.guard';
export { guestGuard } from './guards/guest.guard';
