// Deletes the caller's own account (feature 3). The account is taken from the verified JWT,
// never from the request: an id in the body is only accepted when it names the caller,
// and any other id is refused with 403, so an old app that still sends a contact's id
// cannot delete someone else's account (and does not delete the caller by surprise).
// The account deletion UI arrives with feature 9. The account's contact (name, email,
// phone) and a demo user's rows are deleted with it by the foreign keys (`on delete
// cascade`); the tasks of a shared
// workspace stay, only the account's assignments go. A workspace without another member is
// deleted with everything in it. An owner whose workspace has other members is refused with 409:
// they hand it over or delete it first (feature 29).
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** The `auth_user_id` named in the body, `null` when there is none, `undefined` when the body is not JSON. */
async function requestedUserId(req: Request): Promise<string | null | undefined> {
  const text = await req.text();
  if (text.trim() === '') return null;
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body !== 'object' || body === null) return undefined;
    const id = (body as Record<string, unknown>)['auth_user_id'];
    return typeof id === 'string' ? id : id === undefined ? null : undefined;
  } catch {
    return undefined;
  }
}

/** The untyped client takes the one workspace of a membership for a list. */
function hasOtherMembers(workspace: unknown, ownerId: string): boolean {
  const { members } = workspace as { members: { user_id: string }[] };
  return members.some(({ user_id }) => user_id !== ownerId);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  // Asks Auth and does not only check the signature: a token stays valid for up to an hour after
  // the sign-out, and a copy of it must not delete the account then.
  const { data, error } = await admin.auth.getUser(token);
  const callerId = data?.user?.id;
  if (error || !callerId) {
    return json({ error: 'not signed in' }, 401);
  }

  const requested = await requestedUserId(req);
  if (requested === undefined) return json({ error: 'invalid request body' }, 400);
  if (requested !== null && requested !== callerId) {
    return json({ error: 'you can only delete your own account' }, 403);
  }

  // A trigger on `auth.users` refuses it as well (ADR 0015), but Auth answers that with a 500.
  const { data: shared, error: sharedError } = await admin
    .from('workspace_members')
    .select('role, workspace:workspaces!inner(members:workspace_members(user_id))')
    .eq('user_id', callerId)
    .eq('role', 'owner');
  if (sharedError) return json({ error: 'the account could not be deleted' }, 500);
  if (shared.some(({ workspace }) => hasOtherMembers(workspace, callerId))) {
    return json({ error: 'hand over or delete your workspaces with other members first' }, 409);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(callerId);
  if (deleteError) return json({ error: 'the account could not be deleted' }, 500);

  return json({ success: true }, 200);
});
