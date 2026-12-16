import { Locator, Page } from '@playwright/test';

export interface ContactData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

export async function fillContactForm(dialog: Locator, contact: ContactData): Promise<void> {
  await dialog.getByLabel('First name').fill(contact.firstName);
  await dialog.getByLabel('Last name').fill(contact.lastName);
  await dialog.getByLabel('Email').fill(contact.email);
  await dialog.getByLabel('Phone').fill(contact.phone);
}

/** Opens the edit dialog of the selected contact: a round button on mobile, "Edit" on desktop. */
export async function openEditContact(page: Page, isMobile: boolean): Promise<void> {
  const name = isMobile ? 'Edit contact' : 'Edit';
  await page.getByRole('button', { name, exact: true }).click();
}

/** Deletes the selected contact; on mobile "Delete" exists only inside the edit dialog. */
export async function deleteSelectedContact(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) await openEditContact(page, isMobile);
  const scope = isMobile ? page.getByRole('dialog') : page.getByRole('main');
  await scope.getByRole('button', { name: 'Delete', exact: true }).click();
}
