import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

/**
 * Hands over the one-time token the page was opened with and takes it out of the address at once,
 * so it stays in no history and no screenshot. It comes in the fragment, which no server sees. A
 * second link pasted into the same tab arrives here too. Called in an injection context.
 */
export function watchLinkToken(onToken: (token: string) => void): void {
  const location = inject(Location);
  inject(ActivatedRoute)
    .fragment.pipe(takeUntilDestroyed())
    .subscribe((fragment) => {
      // Nothing but the token: a link with more in it was not made by our mails.
      const token = /^token_hash=([\w-]+)$/.exec(fragment ?? '')?.[1];
      if (!token) return;
      location.replaceState(location.path());
      onToken(token);
    });
}
