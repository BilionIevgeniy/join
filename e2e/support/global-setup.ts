import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

interface LocalConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

/**
 * Runs once before the first browser starts: the journeys create users and data, so they
 * run only against a local Supabase stack, and only when that stack is up.
 */
export default async function globalSetup(): Promise<void> {
  const config = JSON.parse(await readFile('config/local/config.json', 'utf8')) as LocalConfig;
  const { hostname } = new URL(config.supabaseUrl);
  if (!LOCAL_HOSTS.includes(hostname)) {
    throw new Error(`The browser tests run only against a local stack, not ${hostname}.`);
  }
  if (!(await isAuthHealthy(config))) {
    throw new Error('The local Supabase stack is not running: start it with `npm run db:start`.');
  }
  // Every run starts demo boards, and the database refuses new ones above 200.
  execFileSync('npm', ['run', '--silent', 'db:clean-demo'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}

async function isAuthHealthy(config: LocalConfig): Promise<boolean> {
  try {
    const response = await fetch(`${config.supabaseUrl}/auth/v1/health`, {
      headers: { apikey: config.supabasePublishableKey },
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
