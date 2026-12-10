import { beforeAll, describe, expect, it } from 'vitest';
import { adminClient, contactOf, createTask, demoUser, registeredUser, TestUser } from './helpers';

// Demo visitors sign in anonymously. Each gets a private board and never sees the data of
// registered users or of other visitors (ADR 0005).
describe('demo users (anonymous sign-in)', () => {
  let visitor: TestUser;
  let other: TestUser;
  let member: TestUser;
  let memberTaskId: string;

  beforeAll(async () => {
    member = await registeredUser('Member');
    memberTaskId = (await createTask(member.client, 'Real work')).id;
    visitor = await demoUser();
    other = await demoUser();
  });

  it('gets a Guest contact and a seeded demo board of its own', async () => {
    expect(await contactOf(visitor.id)).toMatchObject({
      first_name: 'Guest',
      email: null,
      is_demo: true,
      owner_id: visitor.id,
    });
    const tasks = await visitor.client.from('tasks').select('status');
    const statuses = new Set(tasks.data?.map((task) => task.status));
    expect(statuses).toEqual(new Set(['todo', 'inProgress', 'awaitingFeedback', 'done']));
    const assignments = await visitor.client.from('task_contacts').select('task_id');
    expect(assignments.data?.length).toBeGreaterThan(0);
  });

  it('sees no data of registered users', async () => {
    const { data: tasks } = await visitor.client.from('tasks').select('id').eq('id', memberTaskId);
    const { data: contacts } = await visitor.client
      .from('contacts')
      .select('id')
      .eq('auth_user_id', member.id);
    expect(tasks).toEqual([]);
    expect(contacts).toEqual([]);
  });

  it("sees nothing of another visitor's board", async () => {
    const { data } = await visitor.client.from('contacts').select('owner_id');
    expect(data?.every((row) => row.owner_id === visitor.id)).toBe(true);
    const { data: guest } = await visitor.client
      .from('contacts')
      .select('id')
      .eq('auth_user_id', other.id);
    expect(guest).toEqual([]);
  });

  it('cannot change tasks of registered users', async () => {
    await visitor.client.from('tasks').update({ title: 'Defaced' }).eq('id', memberTaskId);
    await visitor.client.from('tasks').delete().eq('id', memberTaskId);
    const { data } = await adminClient()
      .from('tasks')
      .select('title')
      .eq('id', memberTaskId)
      .single();
    expect(data?.title).toBe('Real work');
  });

  it('creates demo tasks through the RPC, invisible to registered users', async () => {
    const guest = await contactOf(visitor.id);
    const task = await createTask(visitor.client, 'Try it out', [guest!.id]);
    expect(task).toMatchObject({ is_demo: true, owner_id: visitor.id });
    const { data } = await member.client.from('tasks').select('id').eq('id', task.id);
    expect(data).toEqual([]);
  });

  it('cannot assign a contact of a registered user', async () => {
    const memberContact = await contactOf(member.id);
    const own = await visitor.client.from('tasks').select('id').limit(1).single();
    const { error } = await visitor.client
      .from('task_contacts')
      .insert({ task_id: own.data!.id, contact_id: memberContact!.id });
    expect(error).not.toBeNull();
  });

  it('cannot delete its own Guest contact', async () => {
    const guest = await contactOf(visitor.id);
    await visitor.client.from('contacts').delete().eq('id', guest!.id);
    expect(await contactOf(visitor.id)).not.toBeNull();
  });

  it('takes its whole board along when the visitor is deleted', async () => {
    const leaving = await demoUser();
    await adminClient().auth.admin.deleteUser(leaving.id);
    const { data: contacts } = await adminClient()
      .from('contacts')
      .select('id')
      .eq('owner_id', leaving.id);
    const { data: tasks } = await adminClient()
      .from('tasks')
      .select('id')
      .eq('owner_id', leaving.id);
    expect(contacts).toEqual([]);
    expect(tasks).toEqual([]);
  });
});
