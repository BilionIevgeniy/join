import { APP_ENVIRONMENTS, AppConfig, AppEnvironment } from './app-config';

/** Thrown when `config.json` is missing a field or holds a value the app cannot use. */
export class AppConfigError extends Error {
  override readonly name = 'AppConfigError';
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Checks the parsed `config.json` and returns it as a frozen {@link AppConfig}.
 * A hand-written guard instead of a schema library: five fields do not need a dependency.
 * @throws {AppConfigError} naming the first field that is wrong.
 */
export function parseAppConfig(raw: unknown): AppConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AppConfigError('config.json must contain a JSON object');
  }
  const input = raw as Record<string, unknown>;
  const environment = readEnvironment(input['environment']);

  return Object.freeze({
    supabaseUrl: readUrl(input['supabaseUrl'], 'supabaseUrl', environment),
    supabasePublishableKey: readPublishableKey(input['supabasePublishableKey']),
    sentryDsn:
      input['sentryDsn'] === null ? null : readUrl(input['sentryDsn'], 'sentryDsn', environment),
    environment,
    version: readText(input['version'], 'version'),
  });
}

function readText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppConfigError(`${field} must be a non-empty string`);
  }
  return value;
}

/**
 * config.json is public. A secret or service-role key pasted here by mistake would give
 * every visitor full access, so only Supabase publishable keys pass.
 */
function readPublishableKey(value: unknown): string {
  const key = readText(value, 'supabasePublishableKey');
  if (!key.startsWith('sb_publishable_')) {
    throw new AppConfigError(
      'supabasePublishableKey must be a publishable key (sb_publishable_...)',
    );
  }
  return key;
}

function readEnvironment(value: unknown): AppEnvironment {
  const found = APP_ENVIRONMENTS.find((environment) => environment === value);
  if (!found) {
    throw new AppConfigError(`environment must be one of: ${APP_ENVIRONMENTS.join(', ')}`);
  }
  return found;
}

/**
 * An https URL; plain http only for a local host in the `local` environment.
 * A deployed config never points at localhost, so a local config copied into a
 * deployment fails here instead of sending every visitor to their own machine.
 */
function readUrl(value: unknown, field: string, environment: AppEnvironment): string {
  const text = readText(value, field);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new AppConfigError(`${field} must be a URL`);
  }
  const isLocalHost = LOCAL_HOSTS.has(url.hostname);
  if (environment !== 'local' && isLocalHost) {
    throw new AppConfigError(`${field} must not point at ${url.hostname} outside local`);
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost)) {
    throw new AppConfigError(`${field} must use https`);
  }
  return text;
}
