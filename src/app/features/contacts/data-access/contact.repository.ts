import { inject, InjectionToken } from '@angular/core';
import { JoinSupabaseClient, SUPABASE } from '@core/supabase/supabase-client';
import { toDataError } from '@core/supabase/to-data-error';
import { fetchAllPages, PAGE_SIZE } from '@shared/util/fetch-all-pages';
import { Contact, ContactDraft } from '../domain/contact.model';
import { toContact, toContactInsert, toContactUpdate } from './contact.mapper';

/** Reads and writes `contacts`. Every method throws a `DataError` when the request fails. */
export class ContactRepository {
  constructor(private readonly client: JoinSupabaseClient) {}

  async loadAll(signal: AbortSignal): Promise<Contact[]> {
    try {
      const rows = await fetchAllPages(
        (afterId) => {
          const query = this.client.from('contacts').select('*').abortSignal(signal);
          return (afterId ? query.gt('id', afterId) : query).order('id').limit(PAGE_SIZE);
        },
        () => !signal.aborted,
      );
      return rows.map(toContact);
    } catch (err) {
      throw toDataError(err);
    }
  }

  async add(draft: ContactDraft): Promise<Contact> {
    const { data, error } = await this.client
      .from('contacts')
      .insert(toContactInsert(draft))
      .select()
      .single();
    if (error) throw toDataError(error);
    return toContact(data);
  }

  /** @throws `gone` when someone else has deleted the contact. */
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

  /** Deletes a contact without an account; the database refuses any other without an error. */
  async delete(id: string): Promise<void> {
    const { data, error } = await this.client.from('contacts').delete().eq('id', id).select('id');
    if (error) throw toDataError(error);
    if (data.length === 0) throw toDataError(new Error('The contact was not deleted'));
  }
}

export const CONTACT_REPOSITORY = new InjectionToken<ContactRepository>('CONTACT_REPOSITORY', {
  providedIn: 'root',
  factory: () => new ContactRepository(inject(SUPABASE)),
});
