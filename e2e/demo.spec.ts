import { test } from '@playwright/test';
import { expectSummary } from './support/auth';
import { waitForWrite } from './support/wait-for-write';

test('a visitor starts the demo without an account', async ({ page }) => {
  await page.goto('/');
  // An anonymous sign-in is a sign-up without an email.
  await waitForWrite(page, { method: 'POST', path: '/auth/v1/signup' }, () =>
    page.getByRole('button', { name: 'Guest Log in' }).click(),
  );
  await expectSummary(page);
});
