import { execFileSync } from 'node:child_process';
import { expect, Page } from '@playwright/test';
import { uniqueEmail, uniqueLastName } from './test-data';
import { waitForForm } from './wait-for-form';
import { waitForWrite } from './wait-for-write';

export interface TestUser {
  fullName: string;
  email: string;
  password: string;
}

/** Signs up a new user through the form and ends on the summary, signed in. */
export async function signUp(page: Page, firstName = 'Nora'): Promise<TestUser> {
  const lastName = uniqueLastName();
  const email = uniqueEmail(firstName);
  const password = 'Browser-test-1!';

  const submit = page.getByRole('button', { name: 'Sign up' });

  await page.goto('/signup');
  await waitForForm(submit);
  await page.getByLabel('First name').fill(firstName);
  await page.getByLabel('Last name').fill(lastName);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'I accept the Privacy Policy' }).click();
  await waitForWrite(page, { method: 'POST', path: '/auth/v1/signup' }, () => submit.click());
  await expectSummary(page);

  return { fullName: `${firstName} ${lastName}`, email, password };
}

/** The summary, after the greeting that plays once per browser session. */
export async function expectSummary(page: Page): Promise<void> {
  await expect(page).toHaveURL('/summary');
  await expect(page.getByRole('heading', { name: 'Join 360' })).toBeVisible();
}

/**
 * Marks an address as confirmed by email, which invitations ask for. The app has no confirmation
 * until feature 9, so the journey writes what Auth will write then. The local database only: the
 * global setup refuses any other.
 */
export function confirmAddress(email: string): void {
  const sql = `update auth.users set confirmation_sent_at = now() where email = '${email}'`;
  execFileSync('npx', ['supabase', 'db', 'query', sql], { stdio: ['ignore', 'ignore', 'pipe'] });
}
