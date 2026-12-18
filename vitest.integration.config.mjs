// `npm run test:integration`: tests of the database (RLS, grants, triggers, RPCs) and of the
// Edge Functions against the local Supabase stack. The unit tests run through `ng test`.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const app = (folder) => fileURLToPath(new URL(`./src/app/${folder}`, import.meta.url));

export default defineConfig({
  // The path aliases of tsconfig.json: the tests run the app's own repositories.
  resolve: {
    alias: { '@core': app('core'), '@features': app('features'), '@shared': app('shared') },
  },
  test: {
    include: ['supabase/tests/**/*.test.ts'],
    environment: 'node',
    // Angular's libraries ask for the compiler when they are loaded outside an Angular build.
    setupFiles: ['@angular/compiler'],
    globalSetup: ['scripts/supabase-test-env.mjs'],
    // The files share one database; running them one after another keeps the
    // rate limits of the local Auth server out of the way.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
