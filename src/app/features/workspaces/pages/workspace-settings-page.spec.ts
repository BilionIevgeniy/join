import { computed, signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { render, screen, within } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { MembersStore } from '../data-access/members.store';
import { WorkspaceSettingsStore } from '../data-access/workspace-settings.store';
import { WorkspacesStore } from '../data-access/workspaces.store';
import { Member } from '../domain/member.model';
import { permissionsFor } from '../domain/permissions';
import { Workspace } from '../domain/workspace.model';
import { WorkspaceSettingsPage } from './workspace-settings-page';

const team: Workspace = { id: 'w1', name: 'Design  team', role: 'owner', isDemo: false };
const second: Workspace = { id: 'w2', name: 'Second', role: 'owner', isDemo: false };
const anna = { id: 'u1', role: 'owner', firstName: 'Anna', lastName: 'Arendt' } as Member;
const ben = {
  id: 'u2',
  role: 'member',
  firstName: 'Ben',
  lastName: 'Brecht',
  email: 'ben@example.com',
} as Member;
const saved = { isSaved: true, replacement: null };

describe('WorkspaceSettingsPage', () => {
  const current = signal<Workspace | null>(team);
  const workspaces = signal<Workspace[]>([team]);
  const members = signal<Member[]>([]);
  const isLoading = signal(false);
  const toast = { success: vi.fn(), error: vi.fn() };
  const navigate = vi.fn();
  const settings = {
    isSaving: signal(false),
    rename: vi.fn(),
    transfer: vi.fn(),
    delete: vi.fn(),
  };
  const reloadMembers = vi.fn();
  const reloadWorkspaces = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    current.set(team);
    workspaces.set([team]);
    members.set([anna, ben]);
    isLoading.set(false);
  });

  afterEach(() => document.body.replaceChildren());

  async function renderPage() {
    const result = await render(WorkspaceSettingsPage, {
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { currentUserId: signal('u1') } },
        { provide: ToastService, useValue: toast },
        {
          provide: WorkspacesStore,
          useValue: {
            current,
            entities: workspaces,
            permissions: computed(() => permissionsFor(current())),
            reload: reloadWorkspaces,
          },
        },
        {
          provide: MembersStore,
          useValue: { entities: members, isLoading, reload: reloadMembers },
        },
        { provide: WorkspaceSettingsStore, useValue: settings },
        {
          provide: Router,
          useValue: { navigate },
        },
      ],
    });
    reloadMembers.mockClear();
    return { ...result, modal: result.fixture.debugElement.injector.get(ModalService) };
  }

  /** The dialog is made outside the page; the layout, which shows it, is not rendered here. */
  function dialog(modal: ModalService) {
    const element = modal.hostElement()!;
    document.body.append(element);
    return within(element);
  }

  const name = () => screen.getByLabelText('Workspace name');

  describe('the name', () => {
    it('is saved without the spaces around it', async () => {
      settings.rename.mockResolvedValue(saved);
      await renderPage();
      expect(name()).toHaveValue('Design  team');
      await userEvent.clear(name());
      await userEvent.type(name(), ' Studio {Enter}');

      expect(settings.rename).toHaveBeenCalledExactlyOnceWith('Studio');
      expect(toast.success).toHaveBeenCalledWith('The name has been saved.');
    });

    it.each([
      ['   ', 'Enter a name.'],
      ['<b>', 'The characters < and > are not allowed.'],
    ])('explains what is wrong with "%s"', async (typed, message) => {
      await renderPage();
      await userEvent.clear(name());
      await userEvent.type(name(), `${typed}{Enter}`);

      expect(screen.getByText(message)).toBeVisible();
      expect(name()).toHaveAccessibleDescription(message);
      expect(settings.rename).not.toHaveBeenCalled();
    });

    it('takes no more than the 80 characters the database allows', async () => {
      await renderPage();
      await userEvent.clear(name());
      await userEvent.type(name(), 'x'.repeat(81));

      expect(name()).toHaveValue('x'.repeat(80));
    });

    it('stays typed when the workspaces load again, and follows a switch', async () => {
      const { fixture } = await renderPage();
      await userEvent.type(name(), ' of 2027');
      current.set({ ...team });
      await fixture.whenStable();
      expect(name()).toHaveValue('Design  team of 2027');

      current.set(second);
      await fixture.whenStable();
      expect(name()).toHaveValue('Second');
    });

    it('says why it was refused, and asks for the role again', async () => {
      settings.rename.mockResolvedValue({ isSaved: false, message: 'Only the owner can.' });
      await renderPage();
      await userEvent.type(name(), '!{Enter}');

      expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Only the owner can.');
      expect(reloadWorkspaces).toHaveBeenCalledOnce();
      expect(name()).toHaveValue('Design  team!');
    });
  });

  describe('handing over', () => {
    async function choose() {
      const page = await renderPage();
      await userEvent.selectOptions(screen.getByLabelText('New owner'), 'u2');
      await userEvent.click(screen.getByRole('button', { name: 'Hand over' }));
      return { ...page, box: dialog(page.modal) };
    }

    it('asks first, and says that the user gets a new workspace', async () => {
      const replacement = { ...second, name: "Anna's workspace" };
      settings.transfer.mockResolvedValue({ isSaved: true, replacement });
      const { box } = await choose();
      expect(box.getByRole('heading', { name: 'Make Ben Brecht the owner?' })).toBeVisible();
      expect(box.getByText(/you get a new, empty one/)).toBeVisible();
      expect(settings.transfer).not.toHaveBeenCalled();
      await userEvent.click(box.getByRole('button', { name: 'Hand over' }));

      expect(settings.transfer).toHaveBeenCalledExactlyOnceWith('u2');
      await vi.waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "Ben Brecht now owns Design  team. Your new workspace is Anna's workspace.",
        ),
      );
    });

    it('promises no new workspace to somebody who owns another one', async () => {
      workspaces.set([team, second]);
      const { box } = await choose();

      expect(box.queryByText(/new, empty one/)).toBeNull();
    });

    it('says in the form why it was refused', async () => {
      settings.transfer.mockResolvedValue({ isSaved: false, message: 'No longer a member.' });
      const { box, modal } = await choose();
      await userEvent.click(box.getByRole('button', { name: 'Hand over' }));

      expect(await screen.findByText('No longer a member.')).toBeVisible();
      expect(modal.isOpen()).toBe(false);
      expect(reloadMembers).toHaveBeenCalledOnce();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('still says it when that person has left the list', async () => {
      settings.transfer.mockResolvedValue({ isSaved: false, message: 'No longer a member.' });
      const { box } = await choose();
      reloadMembers.mockImplementation(() => members.set([anna]));
      await userEvent.click(box.getByRole('button', { name: 'Hand over' }));

      expect(await screen.findByText('No longer a member.')).toBeVisible();
      expect(screen.getByText(/Nobody else is in it yet/)).toBeVisible();
    });

    it('drops the reason once another person is picked', async () => {
      const cleo = { ...ben, id: 'u3', firstName: 'Cleo' };
      members.set([anna, ben, cleo]);
      settings.transfer.mockResolvedValue({ isSaved: false, message: 'No longer a member.' });
      const { box } = await choose();
      await userEvent.click(box.getByRole('button', { name: 'Hand over' }));
      await screen.findByText('No longer a member.');
      await userEvent.selectOptions(screen.getByLabelText('New owner'), 'u3');

      expect(screen.queryByText('No longer a member.')).toBeNull();
    });

    it('leaves for the board without an error when it worked', async () => {
      settings.transfer.mockImplementation(async () => {
        current.set({ ...team, role: 'member' });
        return saved;
      });
      const { box } = await choose();
      await userEvent.click(box.getByRole('button', { name: 'Hand over' }));

      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/', 'board']));
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('needs a choice', async () => {
      await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Hand over' }));

      expect(screen.getByText('Choose the new owner.')).toBeVisible();
    });

    it('needs another member', async () => {
      members.set([anna]);
      await renderPage();

      expect(screen.getByText(/Nobody else is in it yet/)).toBeVisible();
      expect(screen.queryByLabelText('New owner')).toBeNull();
    });
  });

  describe('deleting', () => {
    async function openDialog() {
      const page = await renderPage();
      await userEvent.click(screen.getByRole('button', { name: 'Delete this workspace' }));
      const box = dialog(page.modal);
      await page.fixture.whenStable();
      return { ...page, box };
    }

    it('says who loses access, and waits for the name', async () => {
      const { box } = await openDialog();
      expect(box.getByText(/right now 1 other person.*a new, empty one/)).toBeVisible();
      const typed = box.getByLabelText(/to confirm/);
      await userEvent.type(typed, 'design team{Enter}');

      expect(box.getByText('This is not the name of the workspace.')).toBeVisible();
      expect(settings.delete).not.toHaveBeenCalled();
    });

    // The name has two spaces, and the page shows one.
    it('takes the name as it is shown, and opens the board', async () => {
      settings.delete.mockResolvedValue(saved);
      const { box } = await openDialog();
      await userEvent.type(box.getByLabelText(/to confirm/), 'Design team');
      await userEvent.click(box.getByRole('button', { name: 'Delete' }));

      expect(settings.delete).toHaveBeenCalledOnce();
      expect(navigate).toHaveBeenCalledWith(['/', 'board']);
    });

    it('keeps the dialog with the reason after an error', async () => {
      settings.delete.mockResolvedValue({ isSaved: false, message: 'Try again.' });
      const { box, modal } = await openDialog();
      await userEvent.type(box.getByLabelText(/to confirm/), 'Design team{Enter}');

      await vi.waitFor(() => expect(box.getByRole('alert')).toHaveTextContent('Try again.'));
      expect(modal.isClosing()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('says the error in a toast when the dialog was closed meanwhile', async () => {
      let answer!: (outcome: unknown) => void;
      settings.delete.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const { box, modal } = await openDialog();
      await userEvent.type(box.getByLabelText(/to confirm/), 'Design team{Enter}');
      modal.dismiss();
      answer({ isSaved: false, message: 'Try again.' });

      await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Try again.'));
    });

    it('is cancelled with Escape', async () => {
      const { modal, box } = await openDialog();
      await userEvent.type(box.getByLabelText(/to confirm/), '{Escape}');

      await vi.waitFor(() => expect(modal.isOpen()).toBe(false));
      expect(settings.delete).not.toHaveBeenCalled();
    });
  });

  it('does not take an unknown list of members for an empty one', async () => {
    members.set([]);
    const { fixture } = await renderPage();
    expect(screen.getByText(/The members could not be loaded/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Delete this workspace' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Load members again' }));
    expect(reloadMembers).toHaveBeenCalledOnce();

    isLoading.set(true);
    await fixture.whenStable();
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete this workspace' })).toBeNull();
  });

  // A switch makes the page again, and the guard does not run for it.
  it('sends a member away, also when they are one from the start', async () => {
    current.set({ ...team, role: 'member' });
    await renderPage();

    expect(navigate).toHaveBeenCalledWith(['/', 'board']);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says so when somebody lost the role while the page was open', async () => {
    const { fixture } = await renderPage();
    current.set({ ...team, role: 'member' });
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/', 'board']);
    expect(toast.error).toHaveBeenCalledWith('You are no longer the owner of Design  team.');
  });
});
