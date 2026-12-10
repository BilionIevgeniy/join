// `npm run test:integration`: tests of the database (RLS, grants, triggers, RPCs) and of the
// Edge Functions against the local Supabase stack. The unit tests run through `ng test`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['supabase/tests/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['scripts/supabase-test-env.mjs'],
    // The files share one database; running them one after another keeps the
    // rate limits of the local Auth server out of the way.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
