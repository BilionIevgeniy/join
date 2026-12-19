import { createClient } from '@supabase/supabase-js';
import { Database } from '../database.types';
import { JoinSupabaseClient } from '../supabase-client';

/** What the client asked the server for. */
export interface SentRequest {
  method: string;
  path: string;
  /** Filters, order and limit as PostgREST reads them, e.g. `{ id: 'eq.c1' }`. */
  params: Record<string, string>;
  body: unknown;
}

/** The answer of the server, or an `Error` for a request that never reached it. */
export type ServerAnswer = { status?: number; body: unknown } | Error;

/**
 * The real Supabase client without a network: a repository test sees the request the server would
 * get, so a wrong table, filter or column fails, and no query builder has to be imitated.
 * @param answers - One per expected request, in order. A request without an answer fails like one
 * that never reached the server. Where the repository hides such an error, check `requests`.
 */
export function fakeSupabase(...answers: ServerAnswer[]): {
  client: JoinSupabaseClient;
  requests: SentRequest[];
} {
  const requests: SentRequest[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = toSentRequest(new URL(String(input)), init);
    requests.push(request);
    const answer = answers.shift() ?? new Error(`No answer for ${request.method} ${request.path}`);
    if (answer instanceof Error) throw answer;
    return Response.json(answer.body, { status: answer.status ?? 200 });
  };
  const client = createClient<Database>('http://supabase.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: crypto.randomUUID() },
    // A failed read is tried again for seconds; the tests want the first answer.
    db: { retry: false },
    global: { fetch },
  });
  return { client, requests };
}

function toSentRequest(url: URL, init?: RequestInit): SentRequest {
  return {
    method: init?.method ?? 'GET',
    path: url.pathname.replace('/rest/v1', ''),
    params: Object.fromEntries(url.searchParams),
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
}
