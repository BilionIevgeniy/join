import { InjectionToken, inject } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { APP_CONFIG } from '@core/config/app-config';
import { Database } from './database.types';

/** The Supabase client typed by the generated {@link Database}: queries and RPCs are checked against the schema. */
export type JoinSupabaseClient = SupabaseClient<Database>;

/**
 * The one Supabase client of the app, created from the runtime configuration (ADR 0003).
 * Only data-access code injects it (architecture rule 1); a test provides a fake instead.
 */
export const SUPABASE = new InjectionToken<JoinSupabaseClient>('SUPABASE', {
  providedIn: 'root',
  factory: () => {
    const config = inject(APP_CONFIG);
    return createClient<Database>(config.supabaseUrl, config.supabasePublishableKey, {
      // By default the client takes a session from the address of the page: a link could sign a
      // user in to the account of its sender, who then reads what they add.
      auth: { detectSessionInUrl: false },
    });
  },
});
