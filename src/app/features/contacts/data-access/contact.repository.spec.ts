import { describe, expect, it } from 'vitest';
import { fakeSupabase } from '@core/supabase/testing/fake-supabase';
import { ContactDraft } from '../domain/contact.model';
import { ContactRow } from './contact.mapper';
import { ContactRepository } from './contact.repository';

const row: ContactRow = {
  id: 'c1',
  first_name: 'Emil',
  last_name: 'Erle',
  email: 'emil@example.com',
  phone: '+49 30 123',
  color: '#FF5EB3',
  initials: 'EE',
  auth_user_id: null,
  created_at: '2026-12-01T10:00:00Z',
  workspace_id: 'w1',
};
const draft: ContactDraft = {
  firstName: 'Emil',
  lastName: 'Erle',
  email: 'emil@example.com',
  phone: '+49 30 123',
};
const columns = {
  first_name: 'Emil',
  last_name: 'Erle',
  email: 'emil@example.com',
  phone: '+49 30 123',
  initials: 'EE',
};
const serverError = { status: 500, body: { code: 'XX000', message: 'internal error' } };

describe('ContactRepository', () => {
  it('loads page after page until one is empty', async () => {
    const { client, requests } = fakeSupabase(
      { body: [row] },
      { body: [{ ...row, id: 'c2' }] },
      { body: [] },
    );

    const contacts = await new ContactRepository(client).loadAll(
      'w1',
      new AbortController().signal,
    );

    expect(contacts.map(({ id, firstName }) => [id, firstName])).toEqual([
      ['c1', 'Emil'],
      ['c2', 'Emil'],
    ]);
    expect(requests.map(({ params }) => params['workspace_id'])).toEqual(Array(3).fill('eq.w1'));
    expect(requests.map(({ path, params }) => [path, params['id'], params['order']])).toEqual([
      ['/contacts', undefined, 'id.asc'],
      ['/contacts', 'gt.c1', 'id.asc'],
      ['/contacts', 'gt.c2', 'id.asc'],
    ]);
  });

  it('creates a contact with its initials and a color', async () => {
    const { client, requests } = fakeSupabase({ status: 201, body: row });

    const contact = await new ContactRepository(client).add('w1', draft);

    expect(contact).toMatchObject({ id: 'c1', firstName: 'Emil', initials: 'EE' });
    expect(requests).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: '/contacts',
        body: { ...columns, workspace_id: 'w1', color: expect.stringMatching(/^#/) },
      }),
    ]);
  });

  it('changes one contact and leaves its color alone', async () => {
    const { client, requests } = fakeSupabase({ body: row });

    await new ContactRepository(client).update('c1', draft);

    expect(requests).toEqual([
      expect.objectContaining({ method: 'PATCH', path: '/contacts', body: columns }),
    ]);
    expect(requests[0].params['id']).toBe('eq.c1');
  });

  it('says that a contact is gone when the change found no row', async () => {
    const { client } = fakeSupabase({
      status: 406,
      body: { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object' },
    });

    await expect(new ContactRepository(client).update('c1', draft)).rejects.toMatchObject({
      code: 'gone',
    });
  });

  it('deletes one contact', async () => {
    const { client, requests } = fakeSupabase({ body: [{ id: 'c1' }] });

    await new ContactRepository(client).delete('c1');

    expect(requests).toEqual([expect.objectContaining({ method: 'DELETE', path: '/contacts' })]);
    expect(requests[0].params['id']).toBe('eq.c1');
  });

  // RLS hides the row of a contact with an account: the server answers with success and no rows.
  it('fails when the database refused to delete the contact', async () => {
    const { client } = fakeSupabase({ body: [] });

    await expect(new ContactRepository(client).delete('c1')).rejects.toMatchObject({
      name: 'DataError',
      code: 'gone',
    });
  });

  it('finds one contact as it is now, or nothing', async () => {
    const { client, requests } = fakeSupabase({ body: [row] }, { body: [] });
    const contacts = new ContactRepository(client);

    expect(await contacts.find('c1')).toMatchObject({ id: 'c1', firstName: 'Emil' });
    expect(requests[0].params['id']).toBe('eq.c1');
    expect(await contacts.find('c1')).toBeNull();
  });

  it.each([
    ['find', (contacts: ContactRepository) => contacts.find('c1')],
    [
      'loadAll',
      (contacts: ContactRepository) => contacts.loadAll('w1', new AbortController().signal),
    ],
    ['add', (contacts: ContactRepository) => contacts.add('w1', draft)],
    ['update', (contacts: ContactRepository) => contacts.update('c1', draft)],
    ['delete', (contacts: ContactRepository) => contacts.delete('c1')],
  ])('%s throws a DataError when the server fails', async (_method, request) => {
    const { client } = fakeSupabase(serverError);

    await expect(request(new ContactRepository(client))).rejects.toMatchObject({
      name: 'DataError',
      code: 'unknown',
    });
  });
});
