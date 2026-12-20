import { DestroyRef, inject } from '@angular/core';
import { createClient } from '@supabase/supabase-js';
import { APP_CONFIG } from '@core/config/app-config';
import { Database } from './database.types';
import { JoinSupabaseClient } from './supabase-client';

/**
 * A second client for a page that a mail links to. Its session lives in memory only: it is not
 * stored, other tabs do not hear of it, and the session of the app stays as it is (ADR 0016).
 * Called in the injection context of that page, with which the client ends.
 */
export function injectMailLinkClient(): JoinSupabaseClient {
  const config = inject(APP_CONFIG);
  const client = createClient<Database>(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      detectSessionInUrl: false,
      persistSession: false,
      autoRefreshToken: false,
      storageKey: 'join-mail-link',
    },
  });
  inject(DestroyRef).onDestroy(() => void client.auth.dispose());
  return client;
}
