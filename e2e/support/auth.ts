import { readFile } from 'node:fs/promises';
import { expect, Page } from '@playwright/test';
import { linkFromMail } from './mail';
import { uniqueEmail, uniqueLastName } from './test-data';
import { waitForForm } from './wait-for-form';
import { waitForWrite } from './wait-for-write';

export interface TestUser {
  fullName: string;
  email: string;
  password: string;
}

const PASSWORD = 'Browser-test-1!';

/** Fills in the sign-up form and ends on "Check your inbox". */
export async function signUpInForm(page: Page, firstName = 'Nora'): Promise<TestUser> {
  const lastName = uniqueLastName();
  const email = uniqueEmail(firstName);
  const submit = page.getByRole('button', { name: 'Sign up' });

  await page.goto('/signup');
  await waitForForm(submit);
  await page.getByLabel('First name').fill(firstName);
  await page.getByLabel('Last name').fill(lastName);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'I accept the Privacy Policy' }).click();
  await waitForWrite(page, { method: 'POST', path: '/auth/v1/signup' }, () => submit.click());
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

  return { fullName: `${firstName} ${lastName}`, email, password: PASSWORD };
}

/** Logs in through the form; the page that opens is up to the test. */
export async function logIn(page: Page, user: Pick<TestUser, 'email' | 'password'>): Promise<void> {
  const submit = page.getByRole('button', { name: 'Log in', exact: true });
  await waitForForm(submit);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await waitForWrite(page, { method: 'POST', path: '/auth/v1/token' }, () => submit.click());
}

/**
 * A new user, signed in and on the summary. The account is made through the API, with the link of
 * its confirmation mail: the journey through the pages has a test of its own (`mail-links.spec.ts`).
 * @param isProven - Without it the address is confirmed, but not proven, as before feature 9.
 */
export async function signUp(
  page: Page,
  firstName = 'Nora',
  { isProven = true } = {},
): Promise<TestUser> {
  const lastName = uniqueLastName();
  const user = { email: uniqueEmail(firstName), password: PASSWORD };
  await callSupabase('/auth/v1/signup', {
    ...user,
    data: { first_name: firstName, last_name: lastName },
  });
  const link = await linkFromMail(user.email, 'Confirm your email address for JOIN');
  const { access_token } = await callSupabase('/auth/v1/verify', {
    type: 'signup',
    token_hash: link.split('#token_hash=')[1],
  });
  if (isProven) await callSupabase('/rest/v1/rpc/confirm_own_email', {}, access_token);

  await page.goto('/login');
  await logIn(page, user);
  await expectSummary(page);
  return { ...user, fullName: `${firstName} ${lastName}` };
}

/** A request to the local stack with the public key of the app, for arranging test data. */
export async function callSupabase(path: string, body: unknown, accessToken?: string) {
  const config = JSON.parse(await readFile('config/local/config.json', 'utf8'));
  const response = await fetch(`${config.supabaseUrl}${path}`, {
    method: 'POST',
    headers: {
      apikey: config.supabasePublishableKey,
      'Content-Type': 'application/json',
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
    body: JSON.stringify(body),
  });
  expect(response.ok, `${path} answered ${response.status}`).toBe(true);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/** The summary, after the greeting that plays once per browser session. */
export async function expectSummary(page: Page): Promise<void> {
  await expect(page).toHaveURL('/summary');
  await expect(page.getByRole('heading', { name: 'Join 360' })).toBeVisible();
}
