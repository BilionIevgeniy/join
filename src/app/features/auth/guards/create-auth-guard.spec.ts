import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  convertToParamMap,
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
  function answerOf(guard: CanActivateFn, url = '/summary', returnUrl?: string): unknown {
    const route = { queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {}) };
    const answer = TestBed.runInInjectionContext(() =>
      guard(route as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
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

  it('authGuard names the page to come back to', () => {
    isLoggedIn.set(false);

    expect(answerOf(authGuard, '/board?search=api')).toBe(
      '/login?returnUrl=%2Fboard%3Fsearch%3Dapi',
    );
  });

  it('guestGuard opens the page the login would lead to, if it is one of the app', () => {
    isLoggedIn.set(true);

    expect(answerOf(guestGuard, '/login', '/board?search=api')).toBe('/board?search=api');
    expect(answerOf(guestGuard, '/login', '//evil.example')).toBe('/summary');
  });
});
