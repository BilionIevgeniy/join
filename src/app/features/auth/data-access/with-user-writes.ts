import { computed, inject, Signal, signal } from '@angular/core';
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
 * @param keyOf - Whose data the store holds when that is narrower than the user: a store of a
 * workspace also drops what arrives after a switch. Called in an injection context.
 */
export function withUserWrites(keyOf?: () => Signal<string | null>) {
  return signalStoreFeature(
    withProps(() => {
      const auth = inject(AuthStore);
      const key = keyOf?.() ?? auth.currentUserId;
      // One flag per key: a save of the last user that hangs must not block the next one.
      const flag = computed(() => {
        key();
        return signal(false);
      });
      return {
        _auth: auth,
        _writeKey: key,
        _toast: inject(ToastService),
        _isSaving: flag,
        /** True while something is created, changed or deleted; the page and its form stay. */
        isSaving: computed(() => flag()()),
      };
    }),
    withMethods(({ _writeKey, _toast }) => ({
      /** @returns The result, or `null` when the write failed or the user (or workspace) has changed. */
      async _writeAsUser<T>({ write, onSaved, onError }: UserWrite<T>): Promise<T | null> {
        const startedFor = _writeKey();
        const isSameUser = () => _writeKey() === startedFor;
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
