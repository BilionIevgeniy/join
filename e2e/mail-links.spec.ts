import { expect, test } from '@playwright/test';
import { expectSummary, logIn, signUp, signUpInForm } from './support/auth';
import { linkFromMail } from './support/mail';
import { uniqueEmail } from './support/test-data';
import { waitForForm } from './support/wait-for-form';
import { waitForWrite } from './support/wait-for-write';

const CONFIRMATION = 'Confirm your email address for JOIN';
const RESET = 'Set a new password for JOIN';

test('a new user confirms the address from the mail, then signs in', async ({ page, browser }) => {
  const user = await signUpInForm(page);
  await expect(page.getByText(user.email)).toBeVisible();

  await test.step('not before the address is confirmed', async () => {
    await page.getByRole('link', { name: 'Log in' }).click();
    const submit = page.getByRole('button', { name: 'Log in', exact: true });
    await waitForForm(submit);
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await submit.click();
    await expect(page.getByText('Please confirm your email address first.')).toBeVisible();
    await page.getByRole('link', { name: 'Send the confirmation email again' }).click();
    await expect(page.getByLabel('Email address')).toHaveValue(user.email);
  });

  const link = await linkFromMail(user.email, CONFIRMATION);
  await test.step('a mail scanner that opens the link does not use it up', async () => {
    const scanner = await browser.newPage();
    await scanner.goto(link);
    await expect(scanner.getByRole('button', { name: 'Confirm my address' })).toBeVisible();
    await scanner.close();
  });

  await page.goto(link);
  // The token stays in no history.
  await expect(page).toHaveURL('/confirm-email');
  const confirm = page.getByRole('button', { name: 'Confirm my address' });
  await waitForForm(confirm);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await confirm.click();
  await expect(page.getByRole('heading', { name: 'Your address is confirmed' })).toBeFocused();

  await page.getByRole('link', { name: 'Log in' }).click();
  await logIn(page, user);
  await expectSummary(page);

  await test.step('the link works once', async () => {
    await page.goto(link);
    await waitForForm(confirm);
    await page.getByLabel('Password', { exact: true }).fill(user.password);
    await confirm.click();
    await expect(page.getByText('This link has expired or was used already.')).toBeVisible();
    await page.goto('/summary');
    await expectSummary(page);
  });
});

test('a user sets a new password from the mail, and every tab is signed out', async ({
  page,
  context,
}) => {
  const user = await signUp(page);
  const newPassword = 'Browser-test-2!';
  const tab = await context.newPage();

  await tab.goto('/forgot-password');
  await waitForForm(tab.getByRole('button', { name: 'Send the link' }));
  await tab.getByLabel('Email address').fill(user.email);
  await waitForWrite(tab, { method: 'POST', path: '/auth/v1/recover' }, () =>
    tab.getByRole('button', { name: 'Send the link' }).click(),
  );
  await expect(tab.getByText(`If ${user.email} has an account`)).toBeVisible();

  await tab.goto(await linkFromMail(user.email, RESET));
  await expect(tab).toHaveURL('/reset-password');
  const save = tab.getByRole('button', { name: 'Save the new password' });
  await waitForForm(save);
  await tab.getByLabel('New password', { exact: true }).fill(user.password);
  await tab.getByLabel('Repeat the new password', { exact: true }).fill(user.password);
  await save.click();
  await expect(tab.getByText(/This is your current password/)).toBeVisible();

  await tab.getByLabel('New password', { exact: true }).fill(newPassword);
  await tab.getByLabel('Repeat the new password', { exact: true }).fill(newPassword);
  await save.click();
  await expect(tab.getByRole('heading', { name: 'Your new password is saved' })).toBeFocused();
  await expect(page).toHaveURL('/login');

  await tab.getByRole('link', { name: 'Log in' }).click();
  await logIn(tab, { email: user.email, password: newPassword });
  await expectSummary(tab);
});

test('an address without an account gets the same answer', async ({ page }) => {
  const email = uniqueEmail('nobody');
  await page.goto('/forgot-password');
  await waitForForm(page.getByRole('button', { name: 'Send the link' }));
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();

  await expect(page.getByText(`If ${email} has an account`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send the link' })).toBeDisabled();
});
