import { expect, Page, test } from '@playwright/test';
import { signUp } from './support/auth';
import { column, taskCard } from './support/board';
import { deleteSelectedContact, fillContactForm } from './support/contacts';
import { nextWeek, uniqueEmail, uniqueLastName, uniqueText } from './support/test-data';
import { waitForForm } from './support/wait-for-form';
import { waitForWrite } from './support/wait-for-write';

/** Moves inside the app, as a user does: a reload would load the board again and hide the bug. */
async function openFromMenu(page: Page, name: 'Board' | 'Contacts'): Promise<void> {
  await page.getByRole('navigation').getByRole('link', { name }).click();
}

test('a task whose assignee was deleted in the same tab can still be saved', async ({
  page,
  isMobile,
}) => {
  const contact = {
    firstName: 'Olga',
    lastName: uniqueLastName(),
    email: uniqueEmail('olga'),
    phone: '+49 151 0000030',
  };
  const title = uniqueText('Outlive the assignee');
  const renamed = uniqueText('Renamed after the delete');
  const dialog = page.getByRole('dialog');
  await signUp(page);

  await test.step('create the contact and a task assigned to it', async () => {
    await page.goto('/contacts');
    const create = dialog.getByRole('button', { name: 'Create contact' });
    await page.getByRole('button', { name: 'Add new contact' }).click();
    await waitForForm(create);
    await fillContactForm(dialog, contact);
    await waitForWrite(page, { method: 'POST', path: '/rest/v1/contacts' }, () => create.click());

    await page.goto('/board');
    await column(page, 'To do').getByRole('button', { name: 'Add task', exact: true }).click();
    await waitForForm(page.getByRole('button', { name: 'Medium', exact: true }));
    await page.getByLabel('Title *', { exact: true }).fill(title);
    await page.getByLabel('Due date *', { exact: true }).fill(nextWeek());
    await page.getByLabel('Category *', { exact: true }).click();
    await page.getByRole('button', { name: 'User Story', exact: true }).click();
    await page.getByLabel('Assigned to', { exact: true }).fill(contact.lastName);
    await page.getByRole('checkbox', { name: contact.lastName }).check();
    await page.getByLabel('Assigned to', { exact: true }).press('Escape');
    await waitForWrite(
      page,
      { method: 'POST', path: '/rest/v1/rpc/create_task_with_contacts' },
      () => page.getByRole('button', { name: 'Create Task', exact: true }).click(),
    );
    await expect(taskCard(page, 'To do', title)).toBeVisible();
  });

  await test.step('delete the contact without reloading', async () => {
    await openFromMenu(page, 'Contacts');
    await page.getByRole('button', { name: contact.lastName }).click();
    await waitForWrite(page, { method: 'DELETE', path: '/rest/v1/contacts' }, () =>
      deleteSelectedContact(page, isMobile),
    );
  });

  await test.step('the task drops the contact and saves', async () => {
    await openFromMenu(page, 'Board');
    await taskCard(page, 'To do', title).click();
    await expect(dialog.getByText(contact.lastName)).toBeHidden();
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    const ok = page.getByRole('button', { name: 'Ok', exact: true });
    await waitForForm(ok);
    await page.getByLabel('Title *', { exact: true }).fill(renamed);
    await waitForWrite(
      page,
      { method: 'POST', path: '/rest/v1/rpc/update_task_with_contacts' },
      () => ok.click(),
    );
    await page.reload();
    await expect(taskCard(page, 'To do', renamed)).toBeVisible();
  });
});
