import { InjectionToken } from '@angular/core';

/** Where the build runs: a developer machine, a pull request preview (the `dev` project) or production. */
export const APP_ENVIRONMENTS = ['local', 'preview', 'production'] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];

/**
 * Runtime settings of one deployment, read from `config.json` before Angular starts
 * (ADR 0003). The same build runs everywhere; only this file differs. Every value is
 * public: the publishable key is meant for browsers, secrets never go here.
 */
export interface AppConfig {
  readonly supabaseUrl: string;
  readonly supabasePublishableKey: string;
  /** Sentry DSN (feature 13); `null` turns error reporting off. */
  readonly sentryDsn: string | null;
  readonly environment: AppEnvironment;
  /** The deployed commit SHA, or `local` on a developer machine. */
  readonly version: string;
}

/** The loaded {@link AppConfig}; provided in `main.ts`, so it exists before any service. */
export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');
