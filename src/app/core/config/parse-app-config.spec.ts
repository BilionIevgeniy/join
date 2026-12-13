import { describe, expect, it } from 'vitest';
import { AppConfigError, parseAppConfig } from './parse-app-config';

const valid = {
  supabaseUrl: 'https://project.supabase.co',
  supabasePublishableKey: 'sb_publishable_test',
  sentryDsn: null,
  environment: 'production',
  version: 'abc1234',
};

describe('parseAppConfig', () => {
  it('returns a valid config unchanged and frozen', () => {
    const config = parseAppConfig(valid);

    expect(config).toEqual(valid);
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('accepts a Sentry DSN that is an https URL', () => {
    const config = parseAppConfig({ ...valid, sentryDsn: 'https://key@o1.ingest.de.sentry.io/1' });

    expect(config.sentryDsn).toBe('https://key@o1.ingest.de.sentry.io/1');
  });

  it.each([null, 'text', 42, ['a']])('rejects %j as the whole file', (raw) => {
    expect(() => parseAppConfig(raw)).toThrow(AppConfigError);
  });

  it.each(['supabaseUrl', 'supabasePublishableKey', 'environment', 'version', 'sentryDsn'])(
    'rejects a config without %s',
    (field) => {
      const raw: Record<string, unknown> = { ...valid };
      delete raw[field];

      expect(() => parseAppConfig(raw)).toThrow(AppConfigError);
    },
  );

  it('rejects an empty string', () => {
    expect(() => parseAppConfig({ ...valid, version: ' ' })).toThrow(
      'version must be a non-empty string',
    );
  });

  it('rejects a key that is not a publishable key, such as a secret key', () => {
    expect(() => parseAppConfig({ ...valid, supabasePublishableKey: 'sb_secret_abc' })).toThrow(
      'supabasePublishableKey must be a publishable key (sb_publishable_...)',
    );
  });

  it('rejects a value of the wrong type', () => {
    expect(() => parseAppConfig({ ...valid, supabasePublishableKey: 123 })).toThrow(
      'supabasePublishableKey must be a non-empty string',
    );
  });

  it('rejects an unknown environment', () => {
    expect(() => parseAppConfig({ ...valid, environment: 'staging' })).toThrow(
      'environment must be one of: local, preview, production',
    );
  });

  it('rejects a Supabase URL that is not a URL', () => {
    expect(() => parseAppConfig({ ...valid, supabaseUrl: 'project.supabase.co' })).toThrow(
      'supabaseUrl must be a URL',
    );
  });

  it('accepts the preview environment of pull request deployments', () => {
    expect(parseAppConfig({ ...valid, environment: 'preview' }).environment).toBe('preview');
  });

  it('rejects localhost in a preview', () => {
    expect(() =>
      parseAppConfig({ ...valid, environment: 'preview', supabaseUrl: 'http://localhost:54321' }),
    ).toThrow('supabaseUrl must not point at localhost outside local');
  });

  it('rejects plain http outside a local host', () => {
    expect(() => parseAppConfig({ ...valid, supabaseUrl: 'http://project.supabase.co' })).toThrow(
      'supabaseUrl must use https',
    );
  });

  it('accepts http on localhost in the local environment', () => {
    const config = parseAppConfig({
      ...valid,
      environment: 'local',
      supabaseUrl: 'http://127.0.0.1:54321',
    });

    expect(config.supabaseUrl).toBe('http://127.0.0.1:54321');
  });

  it('rejects localhost in a deployed environment, even over https', () => {
    expect(() => parseAppConfig({ ...valid, supabaseUrl: 'https://localhost:54321' })).toThrow(
      'supabaseUrl must not point at localhost outside local',
    );
  });
});
