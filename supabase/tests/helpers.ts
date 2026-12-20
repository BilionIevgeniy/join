import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { inject } from 'vitest';
import { Database } from '../../src/app/core/supabase/database.types';

declare module 'vitest' {
  interface ProvidedContext {
    supabase: { url: string; publishableKey: string; secretKey: string };
  }
}

export type Client = SupabaseClient<Database>;

const PASSWORD = 'Integration-test-1!';

function settings() {
  return inject('supabase');
}

function newClient(key: string): Client {
  return createClient<Database>(settings().url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A client with only the publishable key and no session: the role `anon`. */
export function anonClient(): Client {
  return newClient(settings().publishableKey);
}

/** A client that holds nothing but a copied access token. */
export function clientWithToken(accessToken: string): Client {
  return createClient<Database>(settings().url, settings().publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/** The service role: bypasses RLS. Only for arranging and checking test data. */
export function adminClient(): Client {
  return newClient(settings().secretKey);
}

/** A unique email per test run, so the tests need no database reset between runs. */
export function uniqueEmail(name: string): string {
  return `${name}.${crypto.randomUUID().slice(0, 8)}@example.com`;
}

export interface TestUser {
  id: string;
  email: string;
  client: Client;
}

/**
 * A registered user, signed in with the password. The account is confirmed but has never opened a
 * mail, like those from before the confirmation: its address is not proven.
 */
export async function registeredUser(
  firstName: string,
  lastName = 'Tester',
  email = uniqueEmail(firstName.toLowerCase()),
): Promise<TestUser> {
  const created = await adminClient().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: firstName, last_name: lastName },
  });
  if (created.error) throw created.error;
  return { id: created.data.user.id, email, client: await signedIn(email) };
}

/** A new session of an account, opened with the password. */
export async function signedIn(email: string, password = PASSWORD): Promise<Client> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

/** Signs up a user who has opened the link of the confirmation mail, as the app does it. */
export async function provenUser(
  firstName: string,
  email = uniqueEmail(firstName.toLowerCase()),
): Promise<TestUser> {
  const link = await adminClient().auth.admin.generateLink({
    type: 'signup',
    email,
    password: PASSWORD,
    options: { data: { first_name: firstName, last_name: 'Tester' } },
  });
  if (link.error) throw link.error;
  const { id, client } = await openLink('signup', link.data.properties.hashed_token);
  const { error } = await client.rpc('confirm_own_email');
  if (error) throw error;
  return { id, email, client };
}

/** Opens the link of a mail: the session says so in its token (`amr: otp`). */
export async function openLink(type: 'signup' | 'recovery', tokenHash: string) {
  const client = anonClient();
  const { data, error } = await client.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error || !data.user) throw error ?? new Error('the link returned no user');
  return { id: data.user.id, client };
}

/** The token of the mail for a new password, as the link in the mail carries it. */
export async function recoveryToken(email: string): Promise<string> {
  const link = await adminClient().auth.admin.generateLink({ type: 'recovery', email });
  if (link.error) throw link.error;
  return link.data.properties.hashed_token;
}

/**
 * A sign-up as plain HTTP: auth-js replaces the body of a 500 answer with its own message, so
 * only the raw response shows what the server gives away.
 */
export function signUpRaw(email: string, data: Record<string, string>): Promise<Response> {
  return fetch(`${settings().url}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: settings().publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, data }),
  });
}

/** Signs in a new anonymous (demo) user. */
export async function demoUser(): Promise<TestUser> {
  const client = anonClient();
  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user) throw error ?? new Error('anonymous sign-in returned no user');
  return { id: data.user.id, email: '', client };
}

/** The workspace the sign-up trigger created for an account. */
export async function ownWorkspaceOf(userId: string): Promise<string> {
  const { data, error } = await adminClient()
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .eq('role', 'owner')
    .order('joined_at')
    .limit(1)
    .single();
  if (error) throw error;
  return data.workspace_id;
}

/** The contact of an account in a workspace, by default its own one; read as the service role. */
export async function contactOf(userId: string, workspaceId?: string) {
  const query = adminClient().from('contacts').select('*').eq('auth_user_id', userId);
  const { data, error } = await (workspaceId ? query.eq('workspace_id', workspaceId) : query)
    .order('created_at')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Makes `user` a member of the own workspace of `owner`, with a contact there, as accepting an
 * invitation does. Written as the service role: for tests about what members may do.
 * @returns The id of the shared workspace.
 */
export async function shareWorkspace(owner: TestUser, user: TestUser): Promise<string> {
  const workspaceId = await ownWorkspaceOf(owner.id);
  const member = await adminClient()
    .from('workspace_members')
    .insert({ workspace_id: workspaceId, user_id: user.id, role: 'member' });
  if (member.error) throw member.error;
  const { first_name, last_name, email, color, initials } = (await contactOf(user.id))!;
  const contact = await adminClient().from('contacts').insert({
    workspace_id: workspaceId,
    auth_user_id: user.id,
    first_name,
    last_name,
    email,
    color,
    initials,
  });
  if (contact.error) throw contact.error;
  return workspaceId;
}

const ownWorkspaces = new WeakMap<Client, Promise<string>>();

/** The own workspace of whoever is signed in with the client; asked once. */
function ownWorkspaceOfClient(client: Client): Promise<string> {
  const known = ownWorkspaces.get(client);
  if (known) return known;
  const found = client.auth.getSession().then(({ data }) => ownWorkspaceOf(data.session!.user.id));
  ownWorkspaces.set(client, found);
  return found;
}

type TaskInsert = Database['public']['Tables']['tasks']['Insert'];

/** A task for a direct insert. A trigger gives it its number; the generated types do not know that. */
export function taskRow(row: Omit<TaskInsert, 'number'>): TaskInsert {
  return row as TaskInsert;
}

/** A task created through the RPC, in the own workspace of the given user. */
export async function createTask(client: Client, title: string, contactIds: string[] = []) {
  const { data, error } = await client.rpc('create_task_with_contacts', {
    p_workspace_id: await ownWorkspaceOfClient(client),
    task_data: { title, status: 'todo', priority: 'medium', category: 'User Story' },
    contact_ids: contactIds,
  });
  if (error) throw error;
  return data;
}

/**
 * Assigns a contact by a direct insert, as any client can send it. The workspace is left out, as
 * a trigger fills it; the generated types do not know that.
 */
export function assign(client: Client, row: { task_id: string; contact_id: string }) {
  return client
    .from('task_contacts')
    .insert(row as Database['public']['Tables']['task_contacts']['Insert']);
}
