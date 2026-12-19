import { Component, signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ContactsStore } from '@features/contacts';
import { TasksStore } from '@features/tasks';
import { InvitationsStore, Workspace, WorkspacesStore } from '@features/workspaces';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { MainLayout } from './main-layout';

@Component({ selector: 'app-typing-page', template: '<input aria-label="Title" />' })
class TypingPage {}

const own: Workspace = { id: 'w1', name: "Anna's workspace", role: 'owner', isDemo: false };
const team: Workspace = { id: 'w2', name: 'Team', role: 'member', isDemo: false };

describe('MainLayout', () => {
  const userId = signal<string | null>('u1');
  const current = signal<Workspace | null>(team);
  const entityMap = signal<Record<string, Workspace>>({});
  const isOpening = signal(false);
  const hasFailed = signal(false);
  const isLoading = signal(false);
  const hasNone = signal(false);
  const takeLeft = vi.fn(() => false);
  const signOut = vi.fn();
  const reload = vi.fn();
  const reloadInvitations = vi.fn();
  const toast = { success: vi.fn(), error: vi.fn() };
  const list = { isLoading, reload: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    userId.set('u1');
    current.set(team);
    entityMap.set({ w1: own, w2: team });
    isOpening.set(false);
    hasFailed.set(false);
    hasNone.set(false);
    takeLeft.mockReturnValue(false);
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
            isLoggedIn: () => true,
            currentUser: () => null,
            signOut,
          },
        },
        { provide: ContactsStore, useValue: list },
        { provide: TasksStore, useValue: list },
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
            takeLeft,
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
    signOut.mockResolvedValue('this-device');
    const { fixture } = await renderLayout();
    const navigate = vi.spyOn(fixture.debugElement.injector.get(Router), 'navigate');
    navigate.mockResolvedValue(true);

    expect(screen.getByRole('heading', { name: 'Your session has ended' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Back to the login' }));
    expect(signOut).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/', 'login']);
  });

  describe('when the workspace changes', () => {
    it.each([
      ['removed', false, 'error', 'You are no longer a member of Team.'],
      ['leaving', true, 'success', 'You have left Team.'],
    ] as const)('tells a %s member why', async (_who, left, kind, message) => {
      takeLeft.mockReturnValue(left);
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
