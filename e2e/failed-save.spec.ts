import { expect, Page, Route, test } from '@playwright/test';
import { signUp } from './support/auth';
import { column, taskCard } from './support/board';
import { fillContactForm } from './support/contacts';
import { nextWeek, uniqueEmail, uniqueLastName, uniqueText } from './support/test-data';
import { waitForForm } from './support/wait-for-form';
import { waitForWrite } from './support/wait-for-write';

const CREATE_TASK = '/rest/v1/rpc/create_task_with_contacts';
const CONTACTS = '/rest/v1/contacts';

/** Lets the next write to `path` fail with a server error, as an outage would. */
async function failNextWrite(page: Page, path: string): Promise<void> {
  let hasFailed = false;
  await page.route(`**${path}*`, async (route: Route) => {
    if (hasFailed || route.request().method() !== 'POST') return route.fallback();
    hasFailed = true;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'XX000', message: 'injected by the test' }),
    });
  });
}

/** Runs an action and waits for the failed answer of the write it starts. */
async function waitForFailedWrite(page: Page, path: string, action: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === path && r.status() === 500),
    action(),
  ]);
  expect(response.status()).toBe(500);
}

test('a failed task save keeps the input, and the retry creates the task once', async ({
  page,
}) => {
  const title = uniqueText('Survive the outage');
  const titleField = page.getByLabel('Title *', { exact: true });
  const create = page.getByRole('button', { name: 'Create Task', exact: true });
  await signUp(page);
  await page.goto('/board');

  // A dialog on desktop, a page on mobile: the form is the same.
  await column(page, 'To do').getByRole('button', { name: 'Add task', exact: true }).click();
  await waitForForm(page.getByRole('button', { name: 'Medium', exact: true }));
  await titleField.fill(title);
  await page.getByLabel('Due date *', { exact: true }).fill(nextWeek());
  await page.getByLabel('Category *', { exact: true }).click();
  await page.getByRole('button', { name: 'User Story', exact: true }).click();

  await failNextWrite(page, CREATE_TASK);
  await waitForFailedWrite(page, CREATE_TASK, () => create.click());
  await expect(page.getByText('Failed to create task.')).toBeVisible();
  await expect(titleField).toHaveValue(title);

  await waitForWrite(page, { method: 'POST', path: CREATE_TASK }, () => create.click());
  // A save that worked closes the form: the dialog on desktop, the page on mobile.
  await expect(titleField).toBeHidden();
  await page.reload();
  await expect(taskCard(page, 'To do', title)).toHaveCount(1);
});

test('a failed contact save keeps the input, and the retry creates the contact once', async ({
  page,
}) => {
  const contact = {
    firstName: 'Ida',
    lastName: uniqueLastName(),
    email: uniqueEmail('ida'),
    phone: '+49 151 0000020',
  };
  const dialog = page.getByRole('dialog');
  const create = dialog.getByRole('button', { name: 'Create contact' });
  await signUp(page);
  await page.goto('/contacts');

  await page.getByRole('button', { name: 'Add new contact' }).click();
  await waitForForm(create);
  await fillContactForm(dialog, contact);

  await failNextWrite(page, CONTACTS);
  await waitForFailedWrite(page, CONTACTS, () => create.click());
  await expect(page.getByText('Failed to add contact.')).toBeVisible();
  await expect(dialog.getByLabel('Email')).toHaveValue(contact.email);

  await waitForWrite(page, { method: 'POST', path: CONTACTS }, () => create.click());
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: contact.lastName })).toHaveCount(1);
});
