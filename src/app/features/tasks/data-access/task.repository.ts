import { inject, InjectionToken } from '@angular/core';
import { JoinSupabaseClient, SUPABASE } from '@core/supabase/supabase-client';
import { toDataError } from '@core/supabase/to-data-error';
import { Contact } from '@features/contacts';
import { DataError } from '@shared/util/data-error';
import { fetchAllPages, PAGE_SIZE } from '@shared/util/fetch-all-pages';
import { Subtask, Task, TaskDraft, TaskStatus } from '../domain/task.model';
import { TaskRow, toJson, toSavedTask, toTask, toTaskData } from './task.mapper';

const TASK_WITH_CONTACTS = '*, assigned_contacts:task_contacts(contact:contacts(*))';

type ContactsById = Readonly<Record<string, Contact>>;

/**
 * Reads and writes `tasks`. Every method throws a `DataError` when the request fails, with the
 * code `gone` when it changes a task that someone else has deleted.
 */
export class TaskRepository {
  constructor(private readonly client: JoinSupabaseClient) {}

  /** The tasks of one workspace: the database lets a user read all of theirs. */
  async loadAll(workspaceId: string, signal: AbortSignal): Promise<Task[]> {
    try {
      const rows = await fetchAllPages(
        (afterId) => {
          const query = this.client
            .from('tasks')
            .select(TASK_WITH_CONTACTS)
            .eq('workspace_id', workspaceId)
            .abortSignal(signal);
          return (afterId ? query.gt('id', afterId) : query).order('id').limit(PAGE_SIZE);
        },
        () => !signal.aborted,
      );
      return rows.map(toTask);
    } catch (err) {
      throw toDataError(err);
    }
  }

  /** One task as it is now, or `null` when it is gone. */
  async find(id: string): Promise<Task | null> {
    const { data, error } = await this.client
      .from('tasks')
      .select(TASK_WITH_CONTACTS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw toDataError(error);
    return data && toTask(data);
  }

  /**
   * Creates the task and its assignments in one transaction.
   * @param contactsById - The loaded contacts, for the case that the task cannot be read back.
   */
  async add(workspaceId: string, draft: TaskDraft, contactsById: ContactsById): Promise<Task> {
    const { data, error } = await this.client.rpc('create_task_with_contacts', {
      p_workspace_id: workspaceId,
      task_data: toTaskData(draft),
      contact_ids: draft.assigneeIds,
    });
    if (error) throw toDataError(error);
    return this.readBack(data, draft, contactsById);
  }

  /**
   * Changes the task and its assignments in one transaction; see {@link add}.
   * @param expectedVersion - The version the user has seen.
   * @throws `conflict` when the task has another version by now.
   */
  async update(
    id: string,
    draft: TaskDraft,
    expectedVersion: number,
    contactsById: ContactsById,
  ): Promise<Task> {
    const { data, error } = await this.client.rpc('update_task_with_contacts', {
      p_task_id: id,
      task_data: toTaskData(draft),
      contact_ids: draft.assigneeIds,
      expected_version: expectedVersion,
    });
    if (error) throw toDataError(error);
    return this.readBack(data, draft, contactsById);
  }

  /** @returns The version of the task after the move. */
  move(id: string, status: TaskStatus): Promise<number> {
    return this.updateColumns(id, { status });
  }

  /** @returns The version of the task after the change. */
  updateSubtasks(id: string, subtasks: Subtask[]): Promise<number> {
    return this.updateColumns(id, { subtasks: toJson(subtasks) });
  }

  /** Deletes the task; its assignments go with it. A task already gone is no error. */
  async delete(id: string): Promise<void> {
    const { error } = await this.client.from('tasks').delete().eq('id', id);
    if (error) throw toDataError(error);
  }

  private async updateColumns(
    id: string,
    columns: Partial<Pick<TaskRow, 'status' | 'subtasks'>>,
  ): Promise<number> {
    const { data, error } = await this.client
      .from('tasks')
      .update(columns)
      .eq('id', id)
      .select('version');
    if (error) throw toDataError(error);
    if (data.length === 0) throw new DataError('gone', null);
    return data[0].version;
  }

  /**
   * The saved task with its assignees. The save has committed, so a failed read is no error:
   * the form must close, or a second click would create the task twice.
   */
  private async readBack(
    saved: TaskRow,
    draft: TaskDraft,
    contactsById: ContactsById,
  ): Promise<Task> {
    const fallback = () => toSavedTask(saved, draft.assigneeIds, contactsById);
    try {
      return (await this.find(saved.id)) ?? fallback();
    } catch {
      return fallback();
    }
  }
}

export const TASK_REPOSITORY = new InjectionToken<TaskRepository>('TASK_REPOSITORY', {
  providedIn: 'root',
  factory: () => new TaskRepository(inject(SUPABASE)),
});
