import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Workspace } from '../domain/workspace.model';
import { PendingInvitationsStore } from './pending-invitations.store';
import { WORKSPACE_REPOSITORY } from './workspace.repository';
import { WorkspaceSettingsStore } from './workspace-settings.store';
import { WorkspacesStore } from './workspaces.store';

const own: Workspace = { id: 'w1', name: "Anna's workspace", role: 'owner', isDemo: false };
const team: Workspace = { id: 'w2', name: 'Team', role: 'member', isDemo: false };
const fresh: Workspace = { id: 'w9', name: "Anna's workspace", role: 'owner', isDemo: false };
const cleo = { id: 'i1', email: 'cleo@example.com', expiresAt: '2027-01-02T10:00:00Z' };
const offline = new DataError('unknown', null);

describe('what an owner does with a workspace', () => {
  const currentUserId = signal<string | null>(null);
  const toast = { error: vi.fn() };
  const repository = {
    loadOfUser: vi.fn(),
    loadPending: vi.fn(),
    invite: vi.fn(),
    revoke: vi.fn(),
    create: vi.fn(),
    rename: vi.fn(),
    delete: vi.fn(),
    transfer: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    currentUserId.set('anna');
    repository.loadOfUser.mockResolvedValue([own, team]);
    repository.loadPending.mockResolvedValue([cleo]);
    TestBed.configureTestingModule({
      providers: [
        { provide: WORKSPACE_REPOSITORY, useValue: repository },
        { provide: ToastService, useValue: toast },
        { provide: AuthStore, useValue: { currentUserId } },
      ],
    });
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  /** Lets the resources start their loads and take the answers, one after the other. */
  async function settled(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  async function loaded() {
    const workspaces = TestBed.inject(WorkspacesStore);
    const settings = TestBed.inject(WorkspaceSettingsStore);
    await settled();
    return { workspaces, settings };
  }

  describe('creating', () => {
    it('opens the new workspace', async () => {
      const { workspaces, settings } = await loaded();
      repository.create.mockResolvedValue('w3');

      expect(await settings.create('Club')).toEqual({ isSaved: true, replacement: null });
      const club = { id: 'w3', name: 'Club', role: 'owner', isDemo: false };
      expect(workspaces.current()).toEqual(club);
      expect(workspaces.entities()).toEqual([own, team, club]);
    });

    it('says why it was refused', async () => {
      const { workspaces, settings } = await loaded();
      repository.create.mockRejectedValue(new DataError('workspace-limit', null));

      expect(await settings.create('Club')).toEqual({
        isSaved: false,
        message: expect.stringContaining('10 workspaces'),
      });
      expect(workspaces.current()).toEqual(own);
    });
  });

  describe('renaming', () => {
    it('takes the new name, also when the user has switched meanwhile', async () => {
      const { workspaces, settings } = await loaded();
      let answer!: () => void;
      repository.rename.mockReturnValue(new Promise<void>((resolve) => (answer = resolve)));
      const renaming = settings.rename('Studio');
      workspaces.open('w2');
      answer();

      expect(await renaming).toMatchObject({ isSaved: true });
      expect(repository.rename).toHaveBeenCalledExactlyOnceWith('w1', 'Studio');
      expect(workspaces.entityMap()['w1'].name).toBe('Studio');
      expect(workspaces.currentWorkspaceId()).toBe('w2');
    });

    it('is not undone by a load that started before', async () => {
      const { workspaces, settings } = await loaded();
      let answer!: (list: Workspace[]) => void;
      repository.loadOfUser.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      workspaces.reload();
      await settled();
      repository.rename.mockResolvedValue(undefined);
      await settings.rename('Studio');
      repository.loadOfUser.mockResolvedValue([{ ...own, name: 'Studio' }, team]);
      answer([own, team]);
      await settled();

      expect(workspaces.current()?.name).toBe('Studio');
    });

    it('keeps the old name after an error', async () => {
      const { workspaces, settings } = await loaded();
      repository.rename.mockRejectedValue(offline);

      expect(await settings.rename('Studio')).toEqual({
        isSaved: false,
        message: 'The name was not saved. Try again.',
      });
      expect(workspaces.current()).toEqual(own);
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe('handing over', () => {
    it('leaves the user as a member, with a new workspace of their own', async () => {
      const { workspaces, settings } = await loaded();
      repository.transfer.mockResolvedValue(fresh);

      expect(await settings.transfer('ben')).toEqual({ isSaved: true, replacement: fresh });
      expect(repository.transfer).toHaveBeenCalledWith('w1', 'ben');
      expect(workspaces.current()).toEqual({ ...own, role: 'member' });
      expect(workspaces.permissions()).toMatchObject({ canRename: false, canLeave: true });
      expect(workspaces.entities()).toContainEqual(fresh);
    });

    it.each([
      ['gone', 'This person is no longer a member.'],
      ['not-owner', 'Only the owner can do this. The workspace may have a new owner.'],
    ] as const)('says why it was refused: %s', async (code, message) => {
      const { workspaces, settings } = await loaded();
      repository.transfer.mockRejectedValue(new DataError(code, null));

      expect(await settings.transfer('ben')).toEqual({ isSaved: false, message });
      expect(workspaces.current()).toEqual(own);
    });
  });

  describe('deleting', () => {
    it('opens another workspace, and knows that it was the user', async () => {
      const { workspaces, settings } = await loaded();
      repository.delete.mockResolvedValue(null);

      expect(await settings.delete()).toMatchObject({ isSaved: true });
      expect(repository.delete).toHaveBeenCalledExactlyOnceWith('w1');
      expect(workspaces.entities()).toEqual([team]);
      expect(workspaces.currentWorkspaceId()).toBe('w2');
      expect(workspaces.takeEnding('w1')).toBe('deleted');
    });

    it('opens the new workspace when it was the only one', async () => {
      repository.loadOfUser.mockResolvedValue([own]);
      const { workspaces, settings } = await loaded();
      repository.delete.mockResolvedValue(fresh);
      await settings.delete();

      expect(workspaces.current()).toEqual(fresh);
    });

    // Back in the tab, the memberships load again and can be faster than the answer.
    it('knows that it was the user before the answer is there', async () => {
      const { workspaces, settings } = await loaded();
      let answer!: (replacement: null) => void;
      repository.delete.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const deleting = settings.delete();
      repository.loadOfUser.mockResolvedValue([team]);
      workspaces.reload();
      await settled();

      expect(workspaces.currentWorkspaceId()).toBe('w2');
      expect(workspaces.takeEnding('w1')).toBe('deleted');
      answer(null);
      expect(await deleting).toMatchObject({ isSaved: true });
      expect(workspaces.entities()).toEqual([team]);
    });

    it('changes nothing after an error', async () => {
      const { workspaces, settings } = await loaded();
      repository.delete.mockRejectedValue(offline);

      expect(await settings.delete()).toEqual({
        isSaved: false,
        message: 'The workspace was not deleted. Try again.',
      });
      expect(workspaces.current()).toEqual(own);
      expect(workspaces.takeEnding('w1')).toBeNull();
    });
  });

  describe('the open invitations', () => {
    async function loadedPending() {
      const { workspaces } = await loaded();
      const pending = TestBed.inject(PendingInvitationsStore);
      await settled();
      return { workspaces, pending };
    }

    it('are loaded for the owner only', async () => {
      const { workspaces, pending } = await loadedPending();
      expect(pending.entities()).toEqual([cleo]);

      workspaces.open('w2');
      await settled();
      expect(pending.entities()).toEqual([]);
      expect(repository.loadPending).toHaveBeenCalledOnce();
    });

    it('hold a new one once it is saved', async () => {
      const { pending } = await loadedPending();
      const dora = { ...cleo, id: 'i2', email: 'dora@example.com' };
      repository.invite.mockResolvedValue(undefined);
      repository.loadPending.mockResolvedValue([cleo, dora]);

      expect(await pending.invite('dora@example.com')).toEqual({ isSent: true });
      expect(repository.invite).toHaveBeenCalledWith('w1', 'dora@example.com');
      expect(pending.entities()).toEqual([cleo, dora]);
    });

    it('count an invitation as sent when only the list cannot be read', async () => {
      const { pending } = await loadedPending();
      repository.invite.mockResolvedValue(undefined);
      repository.loadPending.mockRejectedValueOnce(offline);

      expect(await pending.invite('dora@example.com')).toEqual({ isSent: true });
    });

    it('say why an address was refused', async () => {
      const { pending } = await loadedPending();
      repository.invite.mockRejectedValue(new DataError('already-member', null));

      expect(await pending.invite('ben@example.com')).toEqual({
        isSent: false,
        message: 'This person is already a member.',
        isUnproven: false,
      });
      expect(toast.error).not.toHaveBeenCalled();
    });

    it.each([
      ['revoked', () => Promise.resolve()],
      ['gone', () => Promise.reject(new DataError('gone', null))],
    ])('leave the list when one is %s', async (outcome, answer) => {
      const { pending } = await loadedPending();
      repository.revoke.mockImplementation(answer);

      expect(await pending.revoke('i1')).toBe(outcome);
      expect(repository.revoke).toHaveBeenCalledWith('w1', 'i1');
      expect(pending.entities()).toEqual([]);
    });

    it('stay when withdrawing one fails', async () => {
      const { pending } = await loadedPending();
      repository.revoke.mockRejectedValue(offline);

      expect(await pending.revoke('i1')).toBe('failed');
      expect(pending.entities()).toEqual([cleo]);
      expect(toast.error).toHaveBeenCalledWith('Failed to withdraw the invitation.');
    });
  });
});
