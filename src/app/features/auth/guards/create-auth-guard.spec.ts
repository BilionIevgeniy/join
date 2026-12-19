import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthStore } from '../data-access/auth.store';
import { authGuard } from './auth.guard';
import { guestGuard } from './guest.guard';

describe('the route guards', () => {
  const isLoggedIn = signal(false);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthStore, useValue: { isLoggedIn } }],
    });
  });

  /** `true`, or the URL the guard sends the user to. */
  function answerOf(guard: CanActivateFn): unknown {
    const answer = TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    return answer instanceof UrlTree ? answer.toString() : answer;
  }

  it.each([
    ['authGuard', authGuard, true, true],
    ['authGuard', authGuard, false, '/login'],
    ['guestGuard', guestGuard, false, true],
    ['guestGuard', guestGuard, true, '/summary'],
  ])('%s: signed in = %3$s → %4$s', (_name, guard, signedIn, answer) => {
    isLoggedIn.set(signedIn);

    expect(answerOf(guard)).toBe(answer);
  });
});
