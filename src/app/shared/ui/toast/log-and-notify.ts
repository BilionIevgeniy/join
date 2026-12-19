import { logUnexpected } from '@shared/util/log-unexpected';
import { ToastService } from './toast.service';

/**
 * Shows a message for an error as a toast, and logs the error when nobody expected it. For an
 * action without a form; a refused form shows its message itself ({@link FormError}).
 * @param operation - Short label of the failed operation, for the log.
 */
export function logAndNotify(
  toast: ToastService,
  operation: string,
  err: unknown,
  userMessage: string,
): void {
  toast.error(userMessage);
  logUnexpected(operation, err);
}
