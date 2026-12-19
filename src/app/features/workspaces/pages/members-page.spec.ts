import { computed, signal } from '@angular/core';
import { Router } from '@angular/router';
import { render, screen, within } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { InvitationsStore } from '../data-access/invitations.store';
import { MembersStore } from '../data-access/members.store';
import { WorkspacesStore } from '../data-access/workspaces.store';
import { Invitation } from '../domain/invitation.model';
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

describe('MembersPage', () => {
  const current = signal<Workspace | null>(team);
  const members = signal<Member[]>([]);
  const membersError = signal<unknown>(undefined);
  const invitations = signal<Invitation[]>([]);
  const isSaving = signal(false);
  const isLoading = signal(false);
  const toast = { success: vi.fn(), error: vi.fn() };
  const router = { navigate: vi.fn() };
  const calls = {
    invite: vi.fn(),
    remove: vi.fn(),
    accept: vi.fn(),
    decline: vi.fn(),
    leave: vi.fn(),
    reloadMembers: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    current.set(team);
    members.set([anna, ben]);
    membersError.set(undefined);
    invitations.set([]);
    isLoading.set(false);
  });

  afterEach(() => document.body.replaceChildren());

  async function renderPage() {
    const result = await render(MembersPage, {
      providers: [
        { provide: AuthStore, useValue: { currentUserId: signal('u1') } },
        { provide: Router, useValue: router },
        { provide: ToastService, useValue: toast },
        {
          provide: WorkspacesStore,
          useValue: {
            current,
            isSaving,
            permissions: computed(() => permissionsFor(current())),
            leave: calls.leave,
          },
        },
        {
          provide: MembersStore,
          useValue: {
            entities: members,
            isLoading,
            isSaving,
            loadError: membersError,
            invite: calls.invite,
            remove: calls.remove,
            reload: calls.reloadMembers,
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
    return { ...result, modal: result.fixture.debugElement.injector.get(ModalService) };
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
  });

  it('lets a member leave, but neither invite nor remove', async () => {
    current.set({ ...team, role: 'member' });
    await renderPage();

    expect(screen.getByRole('button', { name: 'Leave this workspace' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.queryByLabelText('Email address')).toBeNull();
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

    it('keeps the address and says why it was refused, until the user changes it', async () => {
      calls.invite.mockResolvedValue({ isSent: false, message: 'Already a member.' });
      await renderPage();
      await userEvent.type(email(), 'cleo@example.com{Enter}');

      expect(email()).toHaveValue('cleo@example.com');
      expect(toast.success).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('Already a member.');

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
      router.navigate.mockResolvedValue(true);
      await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Accept Club' }));

      expect(calls.accept).toHaveBeenCalledExactlyOnceWith(invitation);
      expect(router.navigate).toHaveBeenCalledWith(['/', 'board']);
      expect(toast.success).toHaveBeenCalledWith('You are now a member of Club.');
    });

    it('stays on the page when it can no longer be accepted', async () => {
      calls.accept.mockResolvedValue(null);
      await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Accept Club' }));

      expect(router.navigate).not.toHaveBeenCalled();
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
