import { expect, test } from '@playwright/test';
import { expectSummary, signUp } from './support/auth';
import { waitForForm } from './support/wait-for-form';
import { waitForWrite } from './support/wait-for-write';

test('a new user signs up, signs out and signs in again', async ({ page }) => {
  const user = await signUp(page);

  await page.getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

  // Signed out for real: a protected page sends back to the login.
  await page.goto('/board');
  await expect(page).toHaveURL('/login');

  const submit = page.getByRole('button', { name: 'Log in', exact: true });
  await waitForForm(submit);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await waitForWrite(page, { method: 'POST', path: '/auth/v1/token' }, () => submit.click());
  await expectSummary(page);
});

// On a shared computer the next person must not find the board, and the user must know it.
test('a user without a connection signs out on this device', async ({ page, context }) => {
  await signUp(page);
  // Loads the app on the board: the code of the login page is not in this tab.
  await page.goto('/board');
  const menu = page.getByRole('button', { name: 'User menu' });
  await expect(menu).toBeVisible();
  await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible();

  await context.setOffline(true);
  await menu.click();
  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page.getByText('You have been signed out on this device.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You are signed out' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'To do' })).toBeHidden();

  await context.setOffline(false);
  await page.getByRole('link', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
});
