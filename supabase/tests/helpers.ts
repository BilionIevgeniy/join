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

/** Signs up a registered user through the Auth API (which fires the sign-up trigger) and signs it in. */
export async function registeredUser(
  firstName: string,
  lastName = 'Tester',
  email = uniqueEmail(firstName.toLowerCase()),
): Promise<TestUser> {
  const client = anonClient();
  const { data, error } = await client.auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { first_name: firstName, last_name: lastName } },
  });
  if (error || !data.user || !data.session) throw error ?? new Error('sign-up returned no session');
  return { id: data.user.id, email, client };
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

/** The contact row the sign-up trigger created for an account, read as the service role. */
export async function contactOf(userId: string) {
  const { data, error } = await adminClient()
    .from('contacts')
    .select('*')
    .eq('auth_user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** A shared task created through the RPC by the given user. */
export async function createTask(client: Client, title: string, contactIds: string[] = []) {
  const { data, error } = await client.rpc('create_task_with_contacts', {
    task_data: { title, status: 'todo', priority: 'medium', category: 'User Story' },
    contact_ids: contactIds,
  });
  if (error) throw error;
  return data;
}
