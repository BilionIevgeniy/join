// The coverage limits of `npm run test:ci`. Everything else about the unit tests is in the `test`
// target of angular.json: its `coverageThresholds` knows no folders, and an `include` list in
// this file would report 0 % for every file.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      // What the tests reach, at most 95 % of the lines and 90 % of the branches: new code needs
      // tests, but nobody has to write one for a line that cannot fail. Never lowered for a commit.
      thresholds: {
        'src/app/features/*/data-access/**': { lines: 94, branches: 86 },
        'src/app/features/*/domain/**': { lines: 95, branches: 90 },
        'src/app/features/*/guards/**': { lines: 95, branches: 90 },
        'src/app/shared/util/**': { lines: 95, branches: 90 },
      },
    },
  },
});
