import { expect, Locator } from '@playwright/test';

/**
 * Waits until Angular has connected a form to its fields. The router inserts a page some
 * milliseconds before its first change detection, which then writes the initial (empty)
 * values: a faster `fill` would be overwritten. A button that is a component of its own is
 * rendered in that same pass, so once it is visible the fields keep what is typed.
 */
export async function waitForForm(button: Locator): Promise<void> {
  await expect(button).toBeVisible();
}
