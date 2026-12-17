// Turns the build that CI tested into a Vercel Build Output API v3 directory and writes
// the deployment's config.json into it (ADR 0003, ADR 0004). Vercel never builds JOIN.
//
// Usage: node scripts/prepare-vercel-output.mjs <build-dir>
// Environment: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, APP_VERSION (required),
//              APP_ENVIRONMENT (production | preview, default production),
//              SENTRY_DSN (optional, empty means none)
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUTPUT_DIR = '.vercel/output';
const STATIC_DIR = join(OUTPUT_DIR, 'static');

function fail(message) {
  console.error(`prepare-vercel-output: ${message}`);
  process.exit(1);
}

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) fail(`${name} is not set`);
  return value;
}

// The same rules as parseAppConfig (src/app/core/config/parse-app-config.ts) for a
// deployed config, checked here so a wrong value stops the deploy instead of the app.
// The script runs in plain Node and cannot import the TypeScript guard: keep both in sync.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

function httpsUrl(name, value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${name} is not a URL`);
  }
  if (url.protocol !== 'https:') fail(`${name} must use https`);
  if (LOCAL_HOSTS.has(url.hostname)) fail(`${name} must not point at ${url.hostname}`);
  return value;
}

// config.json is public: a secret or service-role key must never be written into it.
function publishableKey(name) {
  const key = required(name);
  if (!key.startsWith('sb_publishable_'))
    fail(`${name} must be a publishable key (sb_publishable_...)`);
  return key;
}

// The deployed values of APP_ENVIRONMENTS (src/app/core/config/app-config.ts); `local` is never deployed.
function deployEnvironment() {
  const value = process.env.APP_ENVIRONMENT?.trim() || 'production';
  if (!['production', 'preview'].includes(value)) {
    fail(`APP_ENVIRONMENT must be production or preview, not "${value}"`);
  }
  return value;
}

const buildDir = process.argv[2];
if (!buildDir || !existsSync(join(buildDir, 'index.html'))) {
  fail(`no index.html in "${buildDir ?? ''}"; pass the browser build directory`);
}

const sentryDsn = process.env.SENTRY_DSN?.trim();
const appConfig = {
  supabaseUrl: httpsUrl('SUPABASE_URL', required('SUPABASE_URL')),
  supabasePublishableKey: publishableKey('SUPABASE_PUBLISHABLE_KEY'),
  sentryDsn: sentryDsn ? httpsUrl('SENTRY_DSN', sentryDsn) : null,
  environment: deployEnvironment(),
  version: required('APP_VERSION'),
};

// Copy the build first, write config.json last: a config.json inside the build
// (a local one that slipped in) must stop the deploy, never overwrite this one.
rmSync(OUTPUT_DIR, { recursive: true, force: true });
mkdirSync(OUTPUT_DIR, { recursive: true });
cpSync(buildDir, STATIC_DIR, { recursive: true });
if (existsSync(join(STATIC_DIR, 'config.json'))) {
  fail('the build already contains a config.json; only the deploy may write it');
}
writeFileSync(join(STATIC_DIR, 'config.json'), `${JSON.stringify(appConfig, null, 2)}\n`);

// Security headers on every answer. Only those that cannot break the app: the CSP names only
// `frame-ancestors` for now; the full policy (scripts, `connect-src` per deploy context) is
// feature 19 (context/features/plan/19.hardening.md), which extends this header. Vercel sends
// `Strict-Transport-Security` itself. The deploy job checks each of these on the live domain.
const SECURITY_HEADERS = {
  // No other site may show JOIN in a frame and steer the user's clicks (clickjacking).
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  // A file is only used as the type it is served as.
  'X-Content-Type-Options': 'nosniff',
  // Other sites learn the domain a link came from, not the page.
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // JOIN uses none of these, so nothing running in it can ask for them.
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  // A window JOIN opens gets no handle on JOIN's tab.
  'Cross-Origin-Opener-Policy': 'same-origin',
};

// Routes run in order. The header routes must come before the filesystem phase,
// or a file served from disk never reaches them.
const routes = [
  { src: '^/.*$', headers: SECURITY_HEADERS, continue: true },
  // config.json has no content hash and changes with every deployment.
  { src: '^/config\\.json$', headers: { 'Cache-Control': 'no-cache' }, continue: true },
  { handle: 'filesystem' },
  // SPA fallback for app routes only. A path with a file extension that is not on
  // disk (an old chunk after a deploy) gets a 404, not index.html with status 200.
  { src: '^/(?!.*\\.[a-zA-Z0-9]+$).*$', dest: '/index.html' },
];
writeFileSync(
  join(OUTPUT_DIR, 'config.json'),
  `${JSON.stringify({ version: 3, routes }, null, 2)}\n`,
);

console.log(
  `prepare-vercel-output: ${STATIC_DIR} ready, ${appConfig.environment}, version ${appConfig.version}`,
);
