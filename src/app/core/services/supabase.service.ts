import { Injectable, inject } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { APP_CONFIG } from '@core/config/app-config';

/** SupabaseService — creates and exposes the single Supabase client instance used app-wide. */
@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  private client: SupabaseClient;

  constructor() {
    const config = inject(APP_CONFIG);
    this.client = createClient(config.supabaseUrl, config.supabasePublishableKey);
  }

  /** The shared Supabase client — use this to build queries (`.from(...)`) or call `.auth`. */
  get db(): SupabaseClient {
    return this.client;
  }
}
