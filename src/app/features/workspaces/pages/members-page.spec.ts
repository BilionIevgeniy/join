import { computed, signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { render, screen, within } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { InvitationsStore } from '../data-access/invitations.store';
import { MembersStore } from '../data-access/members.store';
import { PendingInvitationsStore } from '../data-access/pending-invitations.store';
import { WorkspacesStore } from '../data-access/workspaces.store';
import { Invitation, PendingInvitation } from '../domain/invitation.model';
import { Member } from '../domain/member.model';
import { permissionsFor } from '../domain/permissions';
import { Workspace } from '../domain/workspace.model';
import { MembersPage } from './members-page';

const team: Workspace = { id: 'w1', name: 'Team', role: 'owner', isDemo: false };
const anna = { id: 'u1', role: 'owner', firstName: 'Anna', lastName: 'Arendt' } as Member;
const ben = {
  id: 'u2',
  role: 'member',
  firstName: 'Ben',
  lastName: 'Brecht',
  email: 'ben@example.com',
} as Member;
const invitation: Invitation = {
  id: 'i1',
  workspaceName: 'Club',
  inviterName: 'Cleo Curie',
  expiresAt: '2027-01-02T10:00:00Z',
};
const pendingCleo: PendingInvitation = {
  id: 'p1',
  email: 'cleo@example.com',
  expiresAt: '2027-01-02T10:00:00Z',
};

describe('MembersPage', () => {
  const current = signal<Workspace | null>(team);
  const members = signal<Member[]>([]);
  const membersError = signal<unknown>(undefined);
  const invitations = signal<Invitation[]>([]);
  const pending = signal<PendingInvitation[]>([]);
  const pendingError = signal<unknown>(undefined);
  const isSaving = signal(false);
  const isLoading = signal(false);
  const toast = { success: vi.fn(), error: vi.fn() };
  const navigate = vi.fn();
  const calls = {
    invite: vi.fn(),
    remove: vi.fn(),
    accept: vi.fn(),
    decline: vi.fn(),
    leave: vi.fn(),
    reloadMembers: vi.fn(),
    reloadWorkspaces: vi.fn(),
    reloadPending: vi.fn(),
    revoke: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    current.set(team);
    members.set([anna, ben]);
    membersError.set(undefined);
    invitations.set([]);
    pending.set([]);
    pendingError.set(undefined);
    isLoading.set(false);
  });

  afterEach(() => document.body.replaceChildren());

  async function renderPage() {
    const result = await render(MembersPage, {
      providers: [
        { provide: AuthStore, useValue: { currentUserId: signal('u1') } },
        provideRouter([]),
        { provide: ToastService, useValue: toast },
        {
          provide: WorkspacesStore,
          useValue: {
            current,
            isSaving,
            permissions: computed(() => permissionsFor(current())),
            leave: calls.leave,
            reload: calls.reloadWorkspaces,
          },
        },
        {
          provide: MembersStore,
          useValue: {
            entities: members,
            isLoading,
            isSaving,
            loadError: membersError,
            remove: calls.remove,
            reload: calls.reloadMembers,
          },
        },
        {
          provide: PendingInvitationsStore,
          useValue: {
            entities: pending,
            isLoading: signal(false),
            isSaving,
            loadError: pendingError,
            invite: calls.invite,
            revoke: calls.revoke,
            reload: calls.reloadPending,
          },
        },
        {
          provide: InvitationsStore,
          useValue: {
            entities: invitations,
            isSaving,
            loadError: signal(undefined),
            accept: calls.accept,
            decline: calls.decline,
            reload: vi.fn(),
          },
        },
      ],
    });
    const { injector } = result.fixture.debugElement;
    vi.spyOn(injector.get(Router), 'navigate').mockImplementation(navigate);
    return { ...result, modal: injector.get(ModalService) };
  }

  /** The dialog is made outside the page; the layout, which shows it, is not rendered here. */
  function dialog(modal: ModalService) {
    const element = modal.hostElement()!;
    document.body.append(element);
    return within(element);
  }

  const email = () => screen.getByLabelText('Email address');

  it('shows who is in the workspace, and lets the owner remove everyone but themselves', async () => {
    await renderPage();

    expect(screen.getByRole('heading', { name: 'Team' })).toBeVisible();
    expect(screen.getByText('Anna Arendt (you)')).toBeVisible();
    expect(screen.getByText('ben@example.com')).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Remove/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Leave this workspace' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Workspace settings' })).toHaveAttribute(
      'href',
      '/workspace',
    );
  });

  it('lets a member leave, but neither invite nor remove', async () => {
    current.set({ ...team, role: 'member' });
    await renderPage();

    expect(screen.getByRole('button', { name: 'Leave this workspace' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.queryByLabelText('Email address')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Workspace settings' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Open invitations' })).toBeNull();
  });

  it('tells a demo visitor why they cannot invite', async () => {
    current.set({ ...team, isDemo: true });
    await renderPage();

    expect(screen.getByText(/Sign up to work with a team/)).toBeVisible();
    expect(screen.queryByLabelText('Email address')).toBeNull();
  });

  it('offers a retry when the members cannot be loaded', async () => {
    members.set([]);
    membersError.set(new Error('offline'));
    await renderPage();
    calls.reloadMembers.mockClear();

    expect(screen.getByText('The members could not be loaded.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Load members again' }));
    expect(calls.reloadMembers).toHaveBeenCalledOnce();
  });

  describe('inviting', () => {
    it('sends the address and empties the form', async () => {
      calls.invite.mockResolvedValue({ isSent: true });
      await renderPage();
      await userEvent.type(email(), ' cleo@example.com ');
      await userEvent.click(screen.getByRole('button', { name: 'Invite' }));

      expect(calls.invite).toHaveBeenCalledExactlyOnceWith('cleo@example.com');
      expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('cleo@example.com'));
      expect(email()).toHaveValue('');
      expect(email()).toHaveAttribute('aria-invalid', 'false');
    });

    it('leads an owner without a confirmed address to the way to confirm it', async () => {
      const message = 'Your email address is not confirmed yet.';
      calls.invite.mockResolvedValue({ isSent: false, message, isUnproven: true });
      await renderPage();
      const address = screen.getByLabelText('Email address');
      await userEvent.type(address, 'cleo@example.com{Enter}');

      expect(await screen.findByRole('link', { name: 'Confirm your address' })).toHaveAttribute(
        'href',
        '/forgot-password',
      );
      await userEvent.type(address, 'x');
      expect(screen.queryByRole('link', { name: 'Confirm your address' })).toBeNull();
    });

    it('keeps the address and says why it was refused, until the user changes it', async () => {
      calls.invite.mockResolvedValue({ isSent: false, message: 'Already a member.' });
      await renderPage();
      await userEvent.type(email(), 'cleo@example.com{Enter}');

      expect(email()).toHaveValue('cleo@example.com');
      expect(toast.success).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('Already a member.');

      expect(calls.reloadWorkspaces).toHaveBeenCalledOnce();

      await userEvent.type(email(), 'x');
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    });

    it.each([
      ['{Enter}', 'Enter an email address.'],
      ['cleo{Enter}', 'Enter a valid email address, such as name@example.com.'],
    ])('explains what is wrong with "%s" and goes back to the field', async (typed, message) => {
      await renderPage();
      await userEvent.type(email(), typed);

      expect(screen.getByText(message)).toBeVisible();
      expect(email()).toHaveFocus();
      expect(email()).toHaveAccessibleDescription(message);
      expect(calls.invite).not.toHaveBeenCalled();
    });
  });

  describe('open invitations', () => {
    const withdraw = () =>
      userEvent.click(
        screen.getByRole('button', { name: 'Withdraw the invitation for cleo@example.com' }),
      );

    it('are shown with their end, and an empty list says so', async () => {
      const { fixture } = await renderPage();
      expect(screen.getByText('No invitation is waiting for an answer.')).toBeVisible();

      pending.set([pendingCleo]);
      await fixture.whenStable();
      expect(screen.getByText('cleo@example.com')).toBeVisible();
      expect(screen.getByText('Open until January 2, 2027')).toBeVisible();
    });

    it('offer a retry when they cannot be loaded', async () => {
      pendingError.set(new Error('offline'));
      await renderPage();
      calls.reloadPending.mockClear();
      await userEvent.click(screen.getByRole('button', { name: 'Load open invitations again' }));

      expect(calls.reloadPending).toHaveBeenCalledOnce();
    });

    it('are withdrawn once confirmed', async () => {
      pending.set([pendingCleo]);
      calls.revoke.mockResolvedValue('revoked');
      const { modal } = await renderPage();
      await withdraw();
      expect(calls.revoke).not.toHaveBeenCalled();
      await userEvent.click(dialog(modal).getByRole('button', { name: 'Withdraw' }));

      expect(calls.revoke).toHaveBeenCalledExactlyOnceWith('p1');
      await vi.waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith('The invitation is withdrawn.'),
      );
    });

    it('load the members when one was answered first', async () => {
      pending.set([pendingCleo]);
      calls.revoke.mockResolvedValue('gone');
      const { modal } = await renderPage();
      calls.reloadMembers.mockClear();
      await withdraw();
      await userEvent.click(dialog(modal).getByRole('button', { name: 'Withdraw' }));

      await vi.waitFor(() => expect(calls.reloadMembers).toHaveBeenCalledOnce());
      expect(toast.error).toHaveBeenCalledWith('This invitation was no longer open.');
    });

    it('keep the dialog after an error', async () => {
      pending.set([pendingCleo]);
      calls.revoke.mockResolvedValue('failed');
      const { modal } = await renderPage();
      await withdraw();
      await userEvent.click(dialog(modal).getByRole('button', { name: 'Withdraw' }));

      expect(modal.isClosing()).toBe(false);
      expect(calls.reloadWorkspaces).toHaveBeenCalledOnce();
    });
  });

  describe('removing a member', () => {
    it('asks first; the focus starts on Cancel and goes back to the button', async () => {
      const { modal, fixture } = await renderPage();
      const remove = screen.getByRole('button', { name: 'Remove Ben Brecht' });
      await userEvent.click(remove);
      const box = dialog(modal);
      await fixture.whenStable();

      expect(box.getByRole('heading', { name: 'Remove Ben Brecht?' })).toBeVisible();
      await userEvent.click(box.getByRole('button', { name: 'Cancel' }));
      await vi.waitFor(() => expect(modal.isOpen()).toBe(false));

      expect(calls.remove).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(remove).toHaveFocus());
    });

    it('removes them once confirmed, and says so', async () => {
      calls.remove.mockResolvedValue(true);
      const { modal } = await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Remove Ben Brecht' }));
      await userEvent.click(dialog(modal).getByRole('button', { name: 'Remove' }));

      expect(calls.remove).toHaveBeenCalledExactlyOnceWith('u2');
      await vi.waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith('Ben Brecht has been removed.'),
      );
      expect(screen.getByRole('heading', { name: 'Members' })).toHaveFocus();
    });

    it('keeps the dialog open after an error', async () => {
      calls.remove.mockResolvedValue(false);
      const { modal } = await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Remove Ben Brecht' }));
      await userEvent.click(dialog(modal).getByRole('button', { name: 'Remove' }));

      expect(modal.isClosing()).toBe(false);
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  it('leaves the workspace only once confirmed', async () => {
    current.set({ ...team, role: 'member' });
    const { modal } = await renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Leave this workspace' }));
    expect(calls.leave).not.toHaveBeenCalled();

    await userEvent.click(dialog(modal).getByRole('button', { name: 'Leave' }));
    expect(calls.leave).toHaveBeenCalledOnce();
  });

  describe('an invitation to the user', () => {
    beforeEach(() => invitations.set([invitation]));

    it('says who invites until when, and what the members will see', async () => {
      await renderPage();

      expect(screen.getByText('Club')).toBeVisible();
      expect(screen.getByText(/Cleo Curie invites you/)).toBeVisible();
      expect(screen.getByText(/January 2, 2027/)).toHaveTextContent('name and email address');
    });

    it('opens the board once accepted, and then says so', async () => {
      calls.accept.mockResolvedValue({ id: 'w2' });
      navigate.mockResolvedValue(true);
      await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Accept Club' }));

      expect(calls.accept).toHaveBeenCalledExactlyOnceWith(invitation);
      expect(navigate).toHaveBeenCalledWith(['/', 'board']);
      expect(toast.success).toHaveBeenCalledWith('You are now a member of Club.');
    });

    it('stays on the page when it can no longer be accepted', async () => {
      calls.accept.mockResolvedValue(null);
      await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Accept Club' }));

      expect(navigate).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: 'Members' })).toHaveFocus();
    });

    it('can be declined', async () => {
      calls.decline.mockResolvedValue(true);
      await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Decline Club' }));

      expect(calls.decline).toHaveBeenCalledExactlyOnceWith('i1');
      expect(toast.success).toHaveBeenCalledWith('Invitation declined.');
    });
  });
});
