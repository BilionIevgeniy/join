// Conventional Commits (feat:, fix:, chore:, refactor:, test:, docs:, ci:, perf:, style:).
// Checked on every commit by the commit-msg hook and on every pull request by the ci job.
export default {
  extends: ['@commitlint/config-conventional'],
};
