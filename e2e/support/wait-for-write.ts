import { expect, Page } from '@playwright/test';

/**
 * Runs an action and waits until the server has confirmed its write. Moving a task and
 * toggling a subtask change the screen before the server answers, so a reload right after
 * the click could overtake the request. The method tells the write from the reads that follow.
 */
export async function waitForWrite(
  page: Page,
  write: { method: 'POST' | 'PATCH' | 'DELETE'; path: string },
  action: () => Promise<void>,
): Promise<void> {
  // The wait starts before the action, or a fast answer would be missed.
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === write.method &&
        new URL(candidate.url()).pathname === write.path,
    ),
    action(),
  ]);
  expect(
    response.ok(),
    `${write.method} ${write.path} answered ${response.status()}` +
      (response.status() === 429 ? ' (the Auth rate limit in supabase/config.jsonc)' : ''),
  ).toBe(true);
}
