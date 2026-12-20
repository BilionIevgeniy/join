import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { WorkspacesStore } from '../data-access/workspaces.store';
import { ownerGuard } from './owner-guard';

describe('ownerGuard', () => {
  const isReady = signal(true);
  const canRename = signal(true);

  beforeEach(() => {
    isReady.set(true);
    const permissions = computed(() => ({ canRename: canRename() }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: WorkspacesStore, useValue: { isReady, permissions } },
      ],
    });
  });

  const ask = () =>
    TestBed.runInInjectionContext(() =>
      ownerGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  const readable = (answer: unknown) => (answer instanceof UrlTree ? answer.toString() : answer);

  it.each([
    [true, true],
    [false, '/board'],
  ])('owner = %s → %s', (isOwner, answer) => {
    canRename.set(isOwner);

    expect(readable(ask())).toBe(answer);
  });

  it('waits for the memberships when the app starts on the page', async () => {
    isReady.set(false);
    canRename.set(false);
    const answer = ask() as Promise<unknown>;
    TestBed.tick();

    canRename.set(true);
    isReady.set(true);
    TestBed.tick();

    expect(await answer).toBe(true);
  });
});
