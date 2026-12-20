import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TaskRepository } from '@features/tasks/data-access/task.repository';
import { PAGE_SIZE } from '@shared/util/fetch-all-pages';
import { adminClient, ownWorkspaceOf, registeredUser, taskRow, TestUser } from './helpers';

// The server answers at most `max_rows` (1000) rows and cuts the rest without an error; the
// board and the contact list load in pages (src/app/shared/util/fetch-all-pages.ts).
describe('loading more rows than the server answers at once', () => {
  const marker = `Paged ${crypto.randomUUID().slice(0, 8)}`;
  let reader: TestUser;
  let seededIds: string[];

  beforeAll(async () => {
    reader = await registeredUser('Paula', 'Pager');
    const workspace_id = await ownWorkspaceOf(reader.id);
    const rows = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({
      workspace_id,
      title: `${marker} ${i}`,
      status: 'todo',
      priority: 'medium',
      category: 'User Story',
    }));
    const { data, error } = await adminClient()
      .from('tasks')
      .insert(rows.map(taskRow))
      .select('id');
    if (error) throw error;
    seededIds = data.map((row) => row.id);
  });

  afterAll(async () => {
    await adminClient().from('tasks').delete().like('title', `${marker} %`);
  });

  it('cuts a single request at 1000 rows', async () => {
    const { data, error } = await reader.client.from('tasks').select('id');

    expect(error).toBeNull();
    expect(data).toHaveLength(1000);
  });

  it('gets every row when it loads in pages', async () => {
    const tasks = await new TaskRepository(reader.client).loadAll(
      await ownWorkspaceOf(reader.id),
      new AbortController().signal,
    );

    const loaded = new Set(tasks.map((task) => task.id));
    expect(seededIds.every((id) => loaded.has(id))).toBe(true);
    expect(loaded.size).toBe(tasks.length);
  });
});
