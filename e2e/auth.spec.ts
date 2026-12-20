import { expect, test } from '@playwright/test';
import { callSupabase, logIn, signUp } from './support/auth';
import { uniqueEmail } from './support/test-data';
import { waitForForm } from './support/wait-for-form';

test('a new user signs up, signs out and signs in again', async ({ page }) => {
  const user = await signUp(page);

  await page.getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

  // Signed out for real: a protected page sends to the login, and the login back to it.
  await page.goto('/board');
  await expect(page).toHaveURL('/login?returnUrl=%2Fboard');
  await logIn(page, user);
  await expect(page).toHaveURL('/board');
  await expect(page.getByRole('heading', { name: 'To do' })).toBeVisible();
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

test('a wrong password is explained in the form until it is corrected', async ({ page }) => {
  await page.goto('/login');
  const submit = page.getByRole('button', { name: 'Log in', exact: true });
  await waitForForm(submit);
  await page.getByLabel('Email').fill(uniqueEmail('nobody'));
  await page.getByLabel('Password', { exact: true }).fill('Wrong-password-1!');
  await submit.click();

  const form = page.locator('form');
  await expect(form.getByRole('alert')).toHaveText('Email or password is incorrect.');
  await expect(submit).toBeEnabled();
  await page.getByLabel('Password', { exact: true }).fill('Another-password-1!');
  await expect(form.getByRole('alert')).toBeEmpty();
});

// Somebody could send a link to the real address of JOIN that carries their own session.
test('a link with a session in its address signs nobody in', async ({ page, browser }) => {
  const other = await browser.newPage();
  const sender = await signUp(other);
  await other.close();
  const { access_token, refresh_token, expires_in } = await callSupabase(
    '/auth/v1/token?grant_type=password',
    { email: sender.email, password: sender.password },
  );
  expect(access_token).toBeTruthy();

  await page.goto(
    `/summary#access_token=${access_token}&refresh_token=${refresh_token}` +
      `&expires_in=${expires_in}&token_type=bearer&type=magiclink`,
  );

  await expect(page).toHaveURL(/\/login/);
  await page.goto('/summary');
  await expect(page).toHaveURL(/\/login/);
});

test('a sign-out in one tab signs out the other, which leads back to its page', async ({
  page,
  context,
}) => {
  const user = await signUp(page);
  const other = await context.newPage();
  await other.goto('/contacts');
  await expect(other.getByRole('button', { name: 'Add new contact' })).toBeVisible();

  await page.getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/login');

  await expect(other).toHaveURL('/login?returnUrl=%2Fcontacts', { timeout: 2_000 });
  await expect(other.getByText('Your session has ended. Please log in again.')).toBeVisible();
  await logIn(other, user);
  await expect(other).toHaveURL('/contacts');
});
