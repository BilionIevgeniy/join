import { ToastService } from './toast.service';

/**
 * Logs an error to the console and surfaces a user-facing message via the toast service.
 * Centralizes the "console.error + toast.error" pair repeated across service catch blocks.
 *
 * @param toast - Toast service used to display the message.
 * @param operation - Short label identifying the failed operation, used in the console log.
 * @param err - The caught error.
 * @param userMessage - Human-readable message shown to the user.
 */
export function logAndNotify(
  toast: ToastService,
  operation: string,
  err: unknown,
  userMessage: string,
): void {
  // eslint-disable-next-line no-console -- until the Logger of feature 13 (context/features/plan/13.data-states-errors-monitoring.md)
  console.error(`${operation} failed:`, err);
  toast.error(userMessage);
}
