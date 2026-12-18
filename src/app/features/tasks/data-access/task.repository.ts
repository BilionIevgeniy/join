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

  async loadAll(signal: AbortSignal): Promise<Task[]> {
    try {
      const rows = await fetchAllPages(
        (afterId) => {
          const query = this.client.from('tasks').select(TASK_WITH_CONTACTS).abortSignal(signal);
          return (afterId ? query.gt('id', afterId) : query).order('id').limit(PAGE_SIZE);
        },
        () => !signal.aborted,
      );
      return rows.map(toTask);
    } catch (err) {
      throw toDataError(err);
    }
  }

  /**
   * Creates the task and its assignments in one transaction.
   * @param contactsById - The loaded contacts, for the case that the task cannot be read back.
   */
  async add(draft: TaskDraft, contactsById: ContactsById): Promise<Task> {
    const { data, error } = await this.client.rpc('create_task_with_contacts', {
      task_data: toTaskData(draft),
      contact_ids: draft.assigneeIds,
    });
    if (error) throw toDataError(error);
    return this.readBack(data, draft, contactsById);
  }

  /** Changes the task and replaces its assignments in one transaction; see {@link add}. */
  async update(id: string, draft: TaskDraft, contactsById: ContactsById): Promise<Task> {
    const { data, error } = await this.client.rpc('update_task_with_contacts', {
      p_task_id: id,
      task_data: toTaskData(draft),
      contact_ids: draft.assigneeIds,
    });
    if (error) throw toDataError(error);
    return this.readBack(data, draft, contactsById);
  }

  move(id: string, status: TaskStatus): Promise<void> {
    return this.updateColumns(id, { status });
  }

  updateSubtasks(id: string, subtasks: Subtask[]): Promise<void> {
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
  ): Promise<void> {
    const { data, error } = await this.client
      .from('tasks')
      .update(columns)
      .eq('id', id)
      .select('id');
    if (error) throw toDataError(error);
    if (data.length === 0) throw new DataError('gone', null);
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
      const { data } = await this.client
        .from('tasks')
        .select(TASK_WITH_CONTACTS)
        .eq('id', saved.id)
        .maybeSingle();
      return data ? toTask(data) : fallback();
    } catch {
      return fallback();
    }
  }
}

export const TASK_REPOSITORY = new InjectionToken<TaskRepository>('TASK_REPOSITORY', {
  providedIn: 'root',
  factory: () => new TaskRepository(inject(SUPABASE)),
});
