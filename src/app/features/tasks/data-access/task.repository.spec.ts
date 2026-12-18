import { describe, expect, it } from 'vitest';
import { JoinSupabaseClient } from '@core/supabase/supabase-client';
import { Contact } from '@features/contacts';
import { TaskDraft } from '../domain/task.model';
import { TaskRepository } from './task.repository';

function repositoryWith(client: object): TaskRepository {
  return new TaskRepository(client as JoinSupabaseClient);
}

describe('TaskRepository', () => {
  // The save has committed: reporting an error would keep the form open, and a second click
  // would create the task twice.
  it.each([
    ['answers with an error', () => Promise.resolve({ data: null, error: { message: 'offline' } })],
    ['fails', () => Promise.reject(new Error('offline'))],
  ])('returns a created task when reading it back %s', async (_case, maybeSingle) => {
    const emil = { id: 'c1', firstName: 'Emil' } as Contact;
    const repository = repositoryWith({
      rpc: () => Promise.resolve({ data: { id: 't1' }, error: null }),
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle }) }),
      }),
    });

    const task = await repository.add({ assigneeIds: ['c1'] } as TaskDraft, { c1: emil });

    expect(task).toMatchObject({ id: 't1', assignees: [emil] });
  });

  it('says that the task is gone when a move changed no row', async () => {
    const repository = repositoryWith({
      from: () => ({
        update: () => ({
          eq: () => ({ select: () => Promise.resolve({ data: [], error: null }) }),
        }),
      }),
    });

    await expect(repository.move('t1', 'done')).rejects.toMatchObject({ code: 'gone' });
  });
});
