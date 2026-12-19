import { inject, InjectionToken } from '@angular/core';
import { JoinSupabaseClient, SUPABASE } from '@core/supabase/supabase-client';
import { toDataError } from '@core/supabase/to-data-error';
import { DataError } from '@shared/util/data-error';
import { fetchAllPages, PAGE_SIZE } from '@shared/util/fetch-all-pages';
import { Contact, ContactDraft } from '../domain/contact.model';
import { toContact, toContactInsert, toContactUpdate } from './contact.mapper';

/** Reads and writes `contacts`. Every method throws a `DataError` when the request fails. */
export class ContactRepository {
  constructor(private readonly client: JoinSupabaseClient) {}

  /** The contacts of one workspace: the database lets a user read all of theirs. */
  async loadAll(workspaceId: string, signal: AbortSignal): Promise<Contact[]> {
    try {
      const rows = await fetchAllPages(
        (afterId) => {
          const query = this.client
            .from('contacts')
            .select('*')
            .eq('workspace_id', workspaceId)
            .abortSignal(signal);
          return (afterId ? query.gt('id', afterId) : query).order('id').limit(PAGE_SIZE);
        },
        () => !signal.aborted,
      );
      return rows.map(toContact);
    } catch (err) {
      throw toDataError(err);
    }
  }

  /** One contact as it is now, or `null` when it is gone. */
  async find(id: string): Promise<Contact | null> {
    const { data, error } = await this.client
      .from('contacts')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw toDataError(error);
    return data && toContact(data);
  }

  async add(workspaceId: string, draft: ContactDraft): Promise<Contact> {
    const { data, error } = await this.client
      .from('contacts')
      .insert(toContactInsert(workspaceId, draft))
      .select()
      .single();
    if (error) throw toDataError(error);
    return toContact(data);
  }

  /** @throws `gone` when it was deleted, or belongs to an account by now. */
  async update(id: string, draft: ContactDraft): Promise<Contact> {
    const { data, error } = await this.client
      .from('contacts')
      .update(toContactUpdate(draft))
      .eq('id', id)
      .select()
      .single();
    if (error) throw toDataError(error);
    return toContact(data);
  }

  /**
   * Deletes a contact without an account.
   * @throws `gone` when it was deleted, or belongs to an account by now.
   */
  async delete(id: string): Promise<void> {
    const { data, error } = await this.client.from('contacts').delete().eq('id', id).select('id');
    if (error) throw toDataError(error);
    if (data.length === 0) throw new DataError('gone', null);
  }
}

export const CONTACT_REPOSITORY = new InjectionToken<ContactRepository>('CONTACT_REPOSITORY', {
  providedIn: 'root',
  factory: () => new ContactRepository(inject(SUPABASE)),
});
