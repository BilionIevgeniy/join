import { describe, expect, it } from 'vitest';
import { AuthRepository } from '@features/auth/data-access/auth.repository';
import { ContactRepository } from '@features/contacts/data-access/contact.repository';
import { TaskRepository } from '@features/tasks/data-access/task.repository';
import { WorkspaceRepository } from '@features/workspaces/data-access/workspace.repository';
import { contactOf, createTask, ownWorkspaceOf, provenUser, TestUser } from './helpers';

const { signal } = new AbortController();

// The repositories of the app against the real database, for a person in two workspaces.
describe('a member of two workspaces', () => {
  async function join(owner: TestUser, guest: TestUser): Promise<string> {
    await new WorkspaceRepository(owner.client).invite(await ownWorkspaceOf(owner.id), guest.email);
    const repository = new WorkspaceRepository(guest.client);
    const [invitation] = await repository.loadInvitations(signal);
    return repository.accept(invitation.id);
  }

  it('reads, writes and signs in through the app', async () => {
    const owner = await provenUser('Owner');
    const guest = await provenUser('Guest');
    const shared = await join(owner, guest);
    const own = await ownWorkspaceOf(guest.id);
    await createTask(owner.client, 'Shared');
    await createTask(guest.client, 'Own');

    const workspaces = await new WorkspaceRepository(guest.client).loadOfUser(guest.id, signal);
    expect(workspaces).toEqual([
      { id: own, name: "Guest's workspace", role: 'owner', isDemo: false },
      { id: shared, name: "Owner's workspace", role: 'member', isDemo: false },
    ]);

    const members = await new WorkspaceRepository(guest.client).loadMembers(shared, signal);
    expect(members.map(({ firstName, email, role }) => [firstName, email, role])).toEqual([
      ['Owner', owner.email, 'owner'],
      ['Guest', guest.email, 'member'],
    ]);

    // Both are readable for them; each list shows its own workspace only.
    const tasks = new TaskRepository(guest.client);
    const contacts = new ContactRepository(guest.client);
    expect((await tasks.loadAll(shared, signal)).map(({ title }) => title)).toEqual(['Shared']);
    expect((await tasks.loadAll(own, signal)).map(({ title }) => title)).toEqual(['Own']);
    expect(await contacts.loadAll(shared, signal)).toHaveLength(2);
    expect(await contacts.loadAll(own, signal)).toHaveLength(1);

    const draft = { firstName: 'Nia', lastName: 'New', email: 'nia@example.com', phone: '' };
    const nia = await contacts.add(shared, draft);
    expect(await contacts.loadAll(shared, signal)).toHaveLength(3);
    const { id } = await tasks.add(
      shared,
      {
        title: 'Added by the guest',
        description: '',
        status: 'todo',
        priority: 'medium',
        category: 'User Story',
        subtasks: [],
        files: [],
        dueDate: '2027-01-15',
        assigneeIds: [nia.id],
      },
      {},
    );
    const seen = await new TaskRepository(owner.client).find(id);
    expect(seen?.assignees.map(({ firstName }) => firstName)).toEqual(['Nia']);

    // Two contacts of one account must not lock the user out of the app.
    const contact = await new AuthRepository(guest.client, 'http://localhost').findOwnContact(
      guest.id,
    );
    expect(contact?.id).toBe((await contactOf(guest.id))?.id);

    await new WorkspaceRepository(guest.client).leave(shared);
    expect(await tasks.loadAll(shared, signal)).toEqual([]);
  });
});
