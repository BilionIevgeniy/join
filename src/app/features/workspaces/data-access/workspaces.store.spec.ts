import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Workspace } from '../domain/workspace.model';
import { InvitationsStore } from './invitations.store';
import { MembersStore } from './members.store';
import { WORKSPACE_REPOSITORY } from './workspace.repository';
import { WorkspacesStore } from './workspaces.store';

const own: Workspace = { id: 'w1', name: "Anna's workspace", role: 'owner', isDemo: false };
const team: Workspace = { id: 'w2', name: 'Team', role: 'member', isDemo: false };
const invitation = { id: 'i1', workspaceName: 'Club', inviterName: 'Ben', expiresAt: '' };
const ben = { id: 'u-ben', role: 'member', firstName: 'Ben' };
const offline = new DataError('unknown', null);
const gone = new DataError('gone', null);

describe('the stores of the workspaces feature', () => {
  const currentUserId = signal<string | null>(null);
  const toast = { error: vi.fn() };
  const repository = {
    loadOfUser: vi.fn(),
    loadMembers: vi.fn(),
    loadInvitations: vi.fn(),
    invite: vi.fn(),
    accept: vi.fn(),
    decline: vi.fn(),
    leave: vi.fn(),
    removeMember: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    currentUserId.set('anna');
    repository.loadOfUser.mockResolvedValue([own, team]);
    repository.loadMembers.mockResolvedValue([ben]);
    repository.loadInvitations.mockResolvedValue([invitation]);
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

  async function loadedStore() {
    const store = TestBed.inject(WorkspacesStore);
    await settled();
    return store;
  }

  describe('the current workspace', () => {
    it('is the one joined first, and says what the user may do there', async () => {
      const store = TestBed.inject(WorkspacesStore);
      expect(store.isOpening()).toBe(true);
      expect(store.contextKey()).toBeNull();
      await settled();

      expect(store.isOpening()).toBe(false);
      expect(store.current()).toEqual(own);
      expect(store.contextKey()).toBe('anna:w1');
      expect(store.hasSeveral()).toBe(true);
      expect(store.permissions()).toMatchObject({ canInvite: true, canLeave: false });
    });

    it('changes with a switch, and is open again when the user comes back', async () => {
      const store = await loadedStore();
      store.open('w2');
      expect(store.contextKey()).toBe('anna:w2');
      expect(store.permissions()).toMatchObject({ canInvite: false, canLeave: true });

      currentUserId.set(null);
      expect(store.current()).toBeNull();
      currentUserId.set('anna');
      await settled();
      expect(store.currentWorkspaceId()).toBe('w2');
    });

    it('is not taken over from another user of the same browser', async () => {
      const store = await loadedStore();
      store.open('w2');

      currentUserId.set('ben');
      await settled();

      expect(store.contextKey()).toBe('ben:w1');
    });

    it('cannot be one the user is no member of', async () => {
      const store = await loadedStore();
      store.open('someone-elses');

      expect(store.currentWorkspaceId()).toBe('w1');
    });

    it('falls back to the next one when the membership has ended', async () => {
      const store = await loadedStore();
      store.open('w2');
      repository.loadOfUser.mockResolvedValue([own]);
      store.reload();
      await settled();

      expect(store.currentWorkspaceId()).toBe('w1');
    });

    it('is refused to a write when there is none', () => {
      currentUserId.set(null);

      expect(() => TestBed.inject(WorkspacesStore).requireCurrentId()).toThrow();
    });

    it('works without the storage of the browser', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const store = await loadedStore();
      store.open('w2');

      expect(store.currentWorkspaceId()).toBe('w2');
    });
  });

  it('loads again when a membership has ended while a load was running', async () => {
    const store = await loadedStore();
    store.open('w2');
    let answer!: (workspaces: Workspace[]) => void;
    repository.loadOfUser.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    store.reload();
    await settled();
    repository.leave.mockResolvedValue(undefined);
    await store.leave();
    repository.loadOfUser.mockResolvedValue([own]);
    answer([own, team]);
    await settled();

    expect(store.entities()).toEqual([own]);
  });

  it('knows an account without any workspace from one whose load has failed', async () => {
    repository.loadOfUser.mockResolvedValue([]);
    const store = await loadedStore();

    expect(store.hasNone()).toBe(true);
    expect(store.hasFailed()).toBe(false);
    currentUserId.set(null);
    expect(store.hasNone()).toBe(false);
  });

  describe('a load that fails', () => {
    it('is shown when there is nothing to work with', async () => {
      repository.loadOfUser.mockRejectedValue(offline);
      const store = await loadedStore();

      expect(store.hasFailed()).toBe(true);
      expect(toast.error).toHaveBeenCalledWith('Failed to load your workspaces.');
    });

    it('stays silent in the background and keeps what is open', async () => {
      const store = await loadedStore();
      repository.loadOfUser.mockRejectedValue(offline);
      store.reload();
      expect(store.isOpening()).toBe(false);
      await settled();

      expect(store.current()).toEqual(own);
      expect(store.hasFailed()).toBe(false);
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe('leaving', () => {
    it('opens another workspace', async () => {
      const store = await loadedStore();
      store.open('w2');
      repository.leave.mockResolvedValue(undefined);

      expect(await store.leave()).toBe(true);
      expect(repository.leave).toHaveBeenCalledWith('w2');
      expect(store.entities()).toEqual([own]);
      expect(store.currentWorkspaceId()).toBe('w1');
      // Told once: a later removal from it is another story.
      expect(store.takeLeft('w2')).toBe(true);
      expect(store.takeLeft('w2')).toBe(false);
    });

    it('is done when the owner was faster', async () => {
      const store = await loadedStore();
      store.open('w2');
      repository.leave.mockRejectedValue(gone);

      expect(await store.leave()).toBe(true);
      expect(store.currentWorkspaceId()).toBe('w1');
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('says why it was refused', async () => {
      const store = await loadedStore();
      repository.leave.mockRejectedValue(new DataError('owner-cannot-leave', null));

      expect(await store.leave()).toBe(false);
      expect(store.entities()).toHaveLength(2);
      expect(toast.error).toHaveBeenCalledWith('The owner cannot leave the workspace.');
    });
  });

  describe('members', () => {
    async function loadedMembers() {
      await loadedStore();
      const store = TestBed.inject(MembersStore);
      await settled();
      return store;
    }

    it('are the ones of the current workspace', async () => {
      const store = await loadedMembers();
      expect(store.entities()).toEqual([ben]);

      TestBed.inject(WorkspacesStore).open('w2');
      expect(store.entities()).toEqual([]);
      await settled();
      expect(repository.loadMembers).toHaveBeenLastCalledWith('w2', expect.anything());
    });

    it('are invited by email', async () => {
      const store = await loadedMembers();
      repository.invite.mockResolvedValue(undefined);

      expect(await store.invite('new@example.com')).toEqual({ isSent: true });
      expect(repository.invite).toHaveBeenCalledWith('w1', 'new@example.com');

      repository.invite.mockRejectedValue(new DataError('already-member', null));
      expect(await store.invite('ben@example.com')).toEqual({
        isSent: false,
        message: 'This person is already a member.',
      });
      expect(toast.error).not.toHaveBeenCalled();
    });

    it.each([
      ['was removed', () => Promise.resolve()],
      ['had left already', () => Promise.reject(gone)],
    ])('leave the list when one %s', async (_case, answer) => {
      const store = await loadedMembers();
      repository.removeMember.mockImplementation(answer);

      expect(await store.remove('u-ben')).toBe(true);
      expect(store.entities()).toEqual([]);
      const workspaces = TestBed.inject(WorkspacesStore);
      expect(workspaces.removedUserIds()).toEqual(['u-ben']);
      workspaces.forgetRemovedUsers(['u-ben']);
      expect(workspaces.removedUserIds()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('stay when removing one fails', async () => {
      const store = await loadedMembers();
      repository.removeMember.mockRejectedValue(offline);

      expect(await store.remove('u-ben')).toBe(false);
      expect(store.entities()).toEqual([ben]);
      expect(toast.error).toHaveBeenCalledWith('Failed to remove the member.');
    });

    // The late answer would take a person of the same id off the list of the other workspace.
    it('ignore an answer that arrives after a switch', async () => {
      const store = await loadedMembers();
      let answer!: () => void;
      repository.removeMember.mockReturnValue(new Promise<void>((resolve) => (answer = resolve)));
      const removing = store.remove('u-ben');
      TestBed.inject(WorkspacesStore).open('w2');
      await settled();
      answer();

      expect(await removing).toBe(false);
      expect(store.entities()).toEqual([ben]);
    });

    it('keep the error of a failed load for the page', async () => {
      repository.loadMembers.mockRejectedValue(offline);

      expect((await loadedMembers()).loadError()).toBe(offline);
    });
  });

  describe('invitations', () => {
    async function loadedInvitations() {
      await loadedStore();
      const store = TestBed.inject(InvitationsStore);
      await settled();
      return store;
    }

    it('open the workspace once accepted', async () => {
      const store = await loadedInvitations();
      expect(store.count()).toBe(1);
      repository.accept.mockResolvedValue('w3');

      const club = { id: 'w3', name: 'Club', role: 'member', isDemo: false };
      expect(await store.accept(invitation)).toEqual(club);
      expect(store.count()).toBe(0);
      expect(TestBed.inject(WorkspacesStore).current()).toEqual(club);
    });

    it('leave the list once declined', async () => {
      const store = await loadedInvitations();
      repository.decline.mockResolvedValue(undefined);

      expect(await store.decline('i1')).toBe(true);
      expect(store.entities()).toEqual([]);
      expect(TestBed.inject(WorkspacesStore).current()).toEqual(own);
    });

    it('leave the list with a message when they have ended', async () => {
      const store = await loadedInvitations();
      repository.accept.mockRejectedValue(gone);

      expect(await store.accept(invitation)).toBeNull();
      expect(store.count()).toBe(0);
      expect(toast.error).toHaveBeenCalledWith('This invitation is no longer open.');
    });

    it('stay when the answer does not reach the server', async () => {
      const store = await loadedInvitations();
      repository.decline.mockRejectedValue(offline);

      expect(await store.decline('i1')).toBe(false);
      expect(store.count()).toBe(1);
      expect(toast.error).toHaveBeenCalledWith('Failed to answer the invitation.');
    });

    it('keep the error of a failed load for the page, without a message', async () => {
      repository.loadInvitations.mockRejectedValue(offline);

      expect((await loadedInvitations()).loadError()).toBe(offline);
      expect(toast.error).not.toHaveBeenCalled();
    });
  });
});
