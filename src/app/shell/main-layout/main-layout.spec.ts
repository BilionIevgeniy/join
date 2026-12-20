import { Component, signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ContactsStore } from '@features/contacts';
import { TasksStore } from '@features/tasks';
import {
  InvitationsStore,
  Workspace,
  WorkspaceSettingsStore,
  WorkspacesStore,
} from '@features/workspaces';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { MainLayout } from './main-layout';

@Component({ selector: 'app-typing-page', template: '<input aria-label="Title" />' })
class TypingPage {}

const own: Workspace = { id: 'w1', name: "Anna's workspace", role: 'owner', isDemo: false };
const team: Workspace = { id: 'w2', name: 'Team', role: 'member', isDemo: false };

describe('MainLayout', () => {
  const userId = signal<string | null>('u1');
  const isLoggedIn = signal(true);
  const sessionEnd = signal<'everywhere' | 'this-device' | 'elsewhere' | null>(null);
  const current = signal<Workspace | null>(team);
  const entityMap = signal<Record<string, Workspace>>({});
  const isOpening = signal(false);
  const hasFailed = signal(false);
  const isLoading = signal(false);
  const hasNone = signal(false);
  const takeEnding = vi.fn((): 'left' | 'deleted' | null => null);
  const signOut = vi.fn();
  const reload = vi.fn();
  const reloadInvitations = vi.fn();
  const toast = { success: vi.fn(), error: vi.fn() };
  const list = { isLoading, reload: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    userId.set('u1');
    isLoggedIn.set(true);
    sessionEnd.set(null);
    current.set(team);
    entityMap.set({ w1: own, w2: team });
    isOpening.set(false);
    hasFailed.set(false);
    hasNone.set(false);
    takeEnding.mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  async function renderLayout() {
    return render(MainLayout, {
      providers: [
        provideRouter([{ path: '', component: TypingPage }]),
        {
          provide: AuthStore,
          useValue: {
            currentUserId: userId,
            isLoggedIn,
            sessionEnd,
            isGuest: () => false,
            currentUser: () => null,
            signOut,
          },
        },
        { provide: ContactsStore, useValue: list },
        { provide: TasksStore, useValue: list },
        { provide: WorkspaceSettingsStore, useValue: {} },
        { provide: InvitationsStore, useValue: { count: () => 2, reload: reloadInvitations } },
        {
          provide: WorkspacesStore,
          useValue: {
            current,
            contextKey: () => `${userId()}:${current()?.id}`,
            currentWorkspaceId: () => current()?.id ?? null,
            entityMap,
            entities: () => Object.values(entityMap()),
            hasSeveral: () => false,
            isOpening,
            hasFailed,
            hasNone,
            takeEnding,
            permissions: () => ({ canRename: false }),
            reload,
          },
        },
        { provide: ToastService, useValue: toast },
      ],
    });
  }

  it('says in the menu how many invitations are open', async () => {
    await renderLayout();

    expect(screen.getByRole('link', { name: 'Members 2 open invitations' })).toBeVisible();
  });

  it('keeps the page and what is typed when the user comes back to the tab', async () => {
    const { fixture } = await renderLayout();
    await fixture.debugElement.injector.get(Router).navigateByUrl('/');
    const title = await screen.findByLabelText('Title');
    await userEvent.type(title, 'Half a sentence');

    document.dispatchEvent(new Event('visibilitychange'));
    // The store has the workspace again, as another object.
    current.set({ ...team });
    await fixture.whenStable();

    expect(reload).toHaveBeenCalledOnce();
    expect(reloadInvitations).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Title')).toBe(title);
    expect(title).toHaveValue('Half a sentence');
  });

  it('offers a retry instead of an empty board when no workspace could be loaded', async () => {
    current.set(null);
    hasFailed.set(true);
    await renderLayout();

    expect(screen.getByRole('alert')).toHaveTextContent('Your workspaces could not be loaded.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('says that the session has ended when the account is in no workspace any more', async () => {
    current.set(null);
    hasNone.set(true);
    await renderLayout();

    expect(screen.getByRole('heading', { name: 'Your session has ended' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the login' }));
    expect(signOut).toHaveBeenCalledOnce();
  });

  describe('when the user is signed out', () => {
    async function signedOut(end: 'everywhere' | 'this-device' | 'elsewhere', arrive = true) {
      const { fixture } = await renderLayout();
      const router = fixture.debugElement.injector.get(Router);
      vi.spyOn(router, 'url', 'get').mockReturnValue('/board?search=api');
      const navigate = vi.spyOn(router, 'navigate');
      if (arrive) navigate.mockResolvedValue(true);
      else navigate.mockRejectedValue(new Error('chunk not loaded'));
      sessionEnd.set(end);
      isLoggedIn.set(false);
      await fixture.whenStable();
      return { navigate, fixture };
    }

    it.each([
      ['everywhere', 'success', 'You have been signed out.', {}],
      ['this-device', 'success', 'You have been signed out on this device.', {}],
      [
        'elsewhere',
        'error',
        'Your session has ended. Please log in again.',
        { returnUrl: '/board?search=api' },
      ],
    ] as const)('%s: opens the login and says why', async (end, kind, message, queryParams) => {
      const { navigate } = await signedOut(end);

      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/', 'login'], { queryParams });
      expect(toast[kind]).toHaveBeenCalledExactlyOnceWith(message);
    });

    it('takes the page away when the login cannot be loaded', async () => {
      const { fixture } = await signedOut('this-device', false);
      await fixture.whenStable();

      expect(screen.getByRole('heading', { name: 'You are signed out' })).toBeVisible();
      expect(toast.success).toHaveBeenCalledWith('You have been signed out on this device.');
    });
  });

  describe('when the workspace changes', () => {
    it.each([
      [
        'removed',
        null,
        'error',
        'You no longer have access to Team. It was deleted, or you were removed.',
      ],
      ['leaving', 'left', 'success', 'You have left Team.'],
      ['deleting', 'deleted', 'success', 'Team has been deleted.'],
    ] as const)('tells a %s member why', async (_who, ending, kind, message) => {
      takeEnding.mockReturnValue(ending);
      const { fixture } = await renderLayout();
      const modal = fixture.debugElement.injector.get(ModalService);
      modal.open(TypingPage);

      entityMap.set({ w1: own });
      current.set(own);
      await fixture.whenStable();

      expect(toast[kind]).toHaveBeenCalledExactlyOnceWith(message);
      // A form of the old workspace must not save into the new one.
      expect(modal.isOpen()).toBe(false);
      expect(screen.getByRole('main')).toHaveFocus();
    });

    it('names it as it was called last', async () => {
      takeEnding.mockReturnValue('deleted');
      const { fixture } = await renderLayout();
      const renamed = { ...team, name: 'Studio' };
      entityMap.set({ w1: own, w2: renamed });
      current.set(renamed);
      await fixture.whenStable();
      entityMap.set({ w1: own });
      current.set(own);
      await fixture.whenStable();

      expect(toast.success).toHaveBeenCalledExactlyOnceWith('Studio has been deleted.');
    });

    it('says nothing after a switch, or to the next user', async () => {
      const { fixture } = await renderLayout();
      current.set(own);
      await fixture.whenStable();

      userId.set('u2');
      entityMap.set({ w2: team });
      current.set(team);
      await fixture.whenStable();

      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });
  });
});
