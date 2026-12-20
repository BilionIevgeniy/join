import { describe, expect, it } from 'vitest';
import { createTask, ownWorkspaceOf, registeredUser, shareWorkspace } from './helpers';

describe('task numbers', () => {
  it('count per workspace, without a gap or a double for parallel tasks', async () => {
    const anna = await registeredUser('Anna');
    const ben = await registeredUser('Ben');
    const tasks = await Promise.all(
      Array.from({ length: 20 }, (_, i) => createTask(anna.client, `Task ${i}`)),
    );

    const numbers = tasks.map((task) => task.number).sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect((await createTask(ben.client, 'Elsewhere')).number).toBe(1);
  });

  it('cannot be chosen or changed by a member, and neither can the counter', async () => {
    const anna = await registeredUser('Anna');
    const workspace_id = await ownWorkspaceOf(anna.id);
    const task = await createTask(anna.client, 'Mine');
    const attempts = [
      anna.client
        .from('tasks')
        .insert({ workspace_id, title: 'X', category: 'User Story', number: 99 }),
      anna.client.from('tasks').update({ number: 99 }).eq('id', task.id),
      anna.client.from('workspaces').update({ last_task_number: 99 }).eq('id', workspace_id),
    ];
    for (const attempt of attempts) expect((await attempt).error?.code).toBe('42501');
  });

  it('stay when the task changes, and a deleted one is not used again', async () => {
    const anna = await registeredUser('Anna');
    const ben = await registeredUser('Ben');
    await shareWorkspace(anna, ben);
    const task = await createTask(anna.client, 'First');
    const { data } = await ben.client
      .from('tasks')
      .update({ status: 'done' })
      .eq('id', task.id)
      .select('number')
      .single();
    expect(data?.number).toBe(1);

    await anna.client.from('tasks').delete().eq('id', task.id);
    expect((await createTask(anna.client, 'Second')).number).toBe(2);
  });
});
