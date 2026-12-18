import { computed, inject, signal } from '@angular/core';
import { signalStoreFeature, withMethods, withProps } from '@ngrx/signals';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { ToastService } from '@shared/ui/toast/toast.service';
import { withLoading } from '@shared/util/with-loading';
import { AuthStore } from './auth.store';

export interface UserWrite<T> {
  write: () => Promise<T>;
  onSaved: (result: T) => void;
  onError: (err: unknown) => void;
}

/**
 * For a store that writes data of the signed-in user. A store lives as long as the tab, so an
 * answer can arrive after another user has signed in: it is dropped, with its messages.
 */
export function withUserWrites() {
  return signalStoreFeature(
    withProps(() => {
      const auth = inject(AuthStore);
      // One flag per user: a save of the last user that hangs must not block the next one.
      const flag = computed(() => {
        auth.currentUserId();
        return signal(false);
      });
      return {
        _auth: auth,
        _toast: inject(ToastService),
        _isSaving: flag,
        /** True while something is created, changed or deleted; the page and its form stay. */
        isSaving: computed(() => flag()()),
      };
    }),
    withMethods(({ _auth, _toast }) => ({
      /** @returns The result, or `null` when the write failed or the user has changed. */
      async _writeAsUser<T>({ write, onSaved, onError }: UserWrite<T>): Promise<T | null> {
        const userId = _auth.currentUserId();
        const isSameUser = () => _auth.currentUserId() === userId;
        try {
          const result = await write();
          if (!isSameUser()) return null;
          onSaved(result);
          return result;
        } catch (err) {
          if (isSameUser()) onError(err);
          return null;
        }
      },
      _report: (operation: string, err: unknown, message: string) =>
        logAndNotify(_toast, operation, err, message),
    })),
    withMethods(({ _isSaving, _writeAsUser }) => ({
      /** Like `_writeAsUser`, with `isSaving` set: for a change the user waits for. */
      _save: <T>(write: UserWrite<T>) => withLoading(_isSaving(), () => _writeAsUser(write)),
    })),
  );
}
