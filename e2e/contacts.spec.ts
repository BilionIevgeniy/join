import { expect, test } from '@playwright/test';
import { signUp } from './support/auth';
import { deleteSelectedContact, fillContactForm, openEditContact } from './support/contacts';
import { uniqueEmail, uniqueLastName } from './support/test-data';
import { waitForForm } from './support/wait-for-form';
import { waitForWrite } from './support/wait-for-write';

const CONTACTS = '/rest/v1/contacts';

test('a user creates, edits and deletes a contact', async ({ page, isMobile }) => {
  const contact = {
    firstName: 'Emil',
    lastName: uniqueLastName(),
    email: uniqueEmail('emil'),
    phone: '+49 151 0000010',
  };
  const dialog = page.getByRole('dialog');
  const listEntry = page.getByRole('button', { name: contact.lastName });

  const user = await signUp(page);
  await page.goto('/contacts');

  await test.step('create it', async () => {
    const create = dialog.getByRole('button', { name: 'Create contact' });
    await page.getByRole('button', { name: 'Add new contact' }).click();
    await waitForForm(create);
    await fillContactForm(dialog, contact);
    await waitForWrite(page, { method: 'POST', path: CONTACTS }, () => create.click());
    await page.reload();
    await expect(listEntry).toBeVisible();
  });

  await test.step('edit it', async () => {
    const phone = '+49 151 0000011';
    const save = dialog.getByRole('button', { name: 'Save' });
    await listEntry.click();
    await openEditContact(page, isMobile);
    await waitForForm(save);
    await dialog.getByLabel('Phone').fill(phone);
    await waitForWrite(page, { method: 'PATCH', path: CONTACTS }, () => save.click());
    await page.reload();
    await listEntry.click();
    await expect(page.getByText(phone)).toBeVisible();
  });

  await test.step('delete it', async () => {
    await waitForWrite(page, { method: 'DELETE', path: CONTACTS }, () =>
      deleteSelectedContact(page, isMobile),
    );
    await page.reload();
    // The user's own contact shows that the list has loaded; an empty list would prove nothing.
    await expect(page.getByRole('button', { name: user.fullName })).toBeVisible();
    await expect(listEntry).toBeHidden();
  });
});
