import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchAllPages, PAGE_SIZE } from '../../src/app/shared/util/fetch-all-pages';
import { adminClient, registeredUser, TestUser } from './helpers';

// The server answers at most `max_rows` (1000) rows and cuts the rest without an error; the
// board and the contact list load in pages (src/app/shared/util/fetch-all-pages.ts).
describe('loading more rows than the server answers at once', () => {
  const marker = `Paged ${crypto.randomUUID().slice(0, 8)}`;
  // The same select as the board, with the assignees embedded.
  const BOARD_SELECT = '*, assigned_contacts:task_contacts(contact:contacts(*))';
  let reader: TestUser;
  let seededIds: string[];

  beforeAll(async () => {
    reader = await registeredUser('Paula', 'Pager');
    const rows = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({
      title: `${marker} ${i}`,
      status: 'todo',
      priority: 'medium',
      category: 'User Story',
    }));
    const { data, error } = await adminClient().from('tasks').insert(rows).select('id');
    if (error) throw error;
    seededIds = data.map((row) => row.id);
  });

  afterAll(async () => {
    await adminClient().from('tasks').delete().like('title', `${marker} %`);
  });

  it('cuts a single request at 1000 rows', async () => {
    const { data, error } = await reader.client.from('tasks').select(BOARD_SELECT);

    expect(error).toBeNull();
    expect(data).toHaveLength(1000);
  });

  it('gets every row when it loads in pages', async () => {
    const rows = await fetchAllPages((afterId) => {
      const query = reader.client.from('tasks').select(BOARD_SELECT);
      return (afterId ? query.gt('id', afterId) : query).order('id').limit(PAGE_SIZE);
    });

    const loaded = new Set(rows.map((row) => row.id));
    expect(seededIds.every((id) => loaded.has(id))).toBe(true);
    expect(loaded.size).toBe(rows.length);
  });
});
