// Vitest globalSetup of `npm run test:integration`: reads URL and keys of the running local
// Supabase stack (`supabase status`) and hands them to the tests through `provide`. These
// are the fixed demo keys of the local stack, never the keys of a hosted project.
import { execFileSync } from 'node:child_process';

/** @param {{ provide: (key: string, value: unknown) => void }} project */
export default function setup(project) {
  let status;
  try {
    const output = execFileSync('npx', ['supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    status = JSON.parse(output.slice(output.indexOf('{')));
  } catch {
    throw new Error('The local Supabase stack is not running: start it with `npm run db:start`.');
  }

  const url = new URL(status.API_URL);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) {
    throw new Error(`Integration tests run only against a local stack, not ${url.hostname}.`);
  }

  // Every run starts demo boards, and the database refuses new ones above 200.
  execFileSync('npm', ['run', '--silent', 'db:clean-demo'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });

  project.provide('supabase', {
    url: status.API_URL,
    publishableKey: status.PUBLISHABLE_KEY,
    secretKey: status.SECRET_KEY,
  });
}
