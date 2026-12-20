import { Browser, expect, Page, test } from '@playwright/test';
import { confirmAddress, signUp, TestUser } from './support/auth';
import { createTask, taskCard } from './support/board';
import { uniqueText } from './support/test-data';
import { waitForWrite } from './support/wait-for-write';

const rpc = (name: string) => ({ method: 'POST' as const, path: `/rest/v1/rpc/${name}` });
const switcher = (page: Page) => page.getByRole('combobox', { name: 'Workspace' });

async function openFromMenu(page: Page, role: 'link' | 'button', name: string): Promise<void> {
  // In the header: the members page has a link to the settings too.
  const header = page.getByRole('banner');
  await header.getByRole('button', { name: 'User menu' }).click();
  await header.getByRole(role, { name, exact: true }).click();
}

async function openMembers(page: Page): Promise<void> {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /^Members/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeVisible();
}

async function createWorkspace(page: Page, name: string): Promise<void> {
  await openFromMenu(page, 'button', 'New workspace');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Workspace name')).toBeFocused();
  await dialog.getByLabel('Workspace name').fill(name);
  await waitForWrite(page, rpc('create_workspace'), () =>
    dialog.getByRole('button', { name: 'Create', exact: true }).click(),
  );
  await expect(page.getByText(`${name} is ready.`)).toBeVisible();
  await expect(page).toHaveURL('/board');
}

async function openSettings(page: Page): Promise<void> {
  await openFromMenu(page, 'link', 'Workspace settings');
  await expect(page.getByRole('heading', { name: 'Workspace settings' })).toBeVisible();
}

async function invite(page: Page, email: string): Promise<void> {
  await page.getByLabel('Email address').fill(email);
  await waitForWrite(page, rpc('invite_member'), () =>
    page.getByRole('button', { name: 'Invite', exact: true }).click(),
  );
  await expect(page.getByText(email, { exact: true })).toBeVisible();
}

/** A second person with a browser of their own, as a member of the open workspace. */
async function joinedGuest(owner: Page, browser: Browser): Promise<{ page: Page; user: TestUser }> {
  const page = await (await browser.newContext()).newPage();
  const user = await signUp(page, 'Gina');
  confirmAddress(user.email);
  await openMembers(owner);
  await invite(owner, user.email);
  await page.reload();
  await openMembers(page);
  await waitForWrite(page, rpc('accept_invitation'), () =>
    page.getByRole('button', { name: /^Accept/ }).click(),
  );
  await expect(page).toHaveURL('/board');
  return { page, user };
}

test('an owner creates, renames and hands over a workspace, and leaves it', async ({
  page,
  browser,
}) => {
  const owner = await signUp(page);
  confirmAddress(owner.email);
  const first = uniqueText('Club');
  const renamed = uniqueText('Studio');
  const title = uniqueText('Counted');
  const toDo = page.getByRole('region', { name: 'To do', exact: true });

  await test.step('create a second workspace: its tasks are counted from 1', async () => {
    await page.goto('/board');
    await createTask(page, { title: `${title} at home`, assignee: owner.fullName, subtask: 'A' });
    await createWorkspace(page, first);
    await expect(switcher(page)).toHaveValue(/.+/);
    await expect(taskCard(page, 'To do', `${title} at home`)).toBeHidden();
    await createTask(page, { title: `${title} one`, assignee: owner.fullName, subtask: 'B' });
    await createTask(page, { title: `${title} two`, assignee: owner.fullName, subtask: 'C' });
    await expect(toDo.getByText('#2', { exact: true })).toBeVisible();
    await taskCard(page, 'To do', `${title} one`).click();
    await expect(page.getByRole('dialog').getByText('#1', { exact: true })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  await test.step('switch to the first one and back', async () => {
    await switcher(page).selectOption({ label: "Nora's workspace" });
    await expect(taskCard(page, 'To do', `${title} at home`)).toBeVisible();
    await expect(toDo.getByText('#1', { exact: true })).toBeVisible();
    await switcher(page).selectOption({ label: first });
    await expect(taskCard(page, 'To do', `${title} two`)).toBeVisible();
  });

  await test.step('rename it', async () => {
    await openSettings(page);
    await page.getByLabel('Workspace name').fill(renamed);
    await waitForWrite(page, rpc('rename_workspace'), () =>
      page.getByRole('button', { name: 'Save', exact: true }).click(),
    );
    await expect(switcher(page).getByRole('option', { name: renamed })).toBeAttached();
    await page.reload();
    await expect(page.getByLabel('Workspace name')).toHaveValue(renamed);
  });

  await test.step('the dialog for another one has a field of its own over this page', async () => {
    await openFromMenu(page, 'button', 'New workspace');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Workspace name')).toBeFocused();
    await expect(dialog.getByLabel('Workspace name')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  const { page: guestPage, user: guest } = await joinedGuest(page, browser);

  await test.step('a member is sent away from the settings', async () => {
    await guestPage.goto('/workspace');
    await expect(guestPage).toHaveURL('/board');
  });

  await test.step('hand it over: the settings close', async () => {
    await openSettings(page);
    await page
      .getByLabel('New owner')
      .selectOption({ label: `${guest.fullName} (${guest.email})` });
    await page.getByRole('button', { name: 'Hand over' }).click();
    await waitForWrite(page, rpc('transfer_ownership'), () =>
      page.getByRole('dialog').getByRole('button', { name: 'Hand over' }).click(),
    );
    await expect(page.getByText(`${guest.fullName} now owns ${renamed}.`)).toBeVisible();
    await expect(page).toHaveURL('/board');
  });

  await test.step('the new owner can open them', async () => {
    await guestPage.goto('/workspace');
    await expect(guestPage.getByLabel('Workspace name')).toHaveValue(renamed);
    await openMembers(guestPage);
    await expect(guestPage.getByText(owner.email)).toBeVisible();
  });

  await test.step('the old owner leaves', async () => {
    await openMembers(page);
    await page.getByRole('button', { name: 'Leave this workspace' }).click();
    await waitForWrite(page, rpc('leave_workspace'), () =>
      page.getByRole('dialog').getByRole('button', { name: 'Leave', exact: true }).click(),
    );
    await expect(page.getByText(`You have left ${renamed}.`)).toBeVisible();
    await expect(switcher(page)).toBeHidden();
  });
});

test('deleting the last own workspace gives a new one, and the member is told', async ({
  page,
  browser,
}) => {
  const owner = await signUp(page);
  confirmAddress(owner.email);
  const { page: guestPage } = await joinedGuest(page, browser);
  await openSettings(page);
  await page.getByRole('button', { name: 'Delete this workspace' }).click();
  const dialog = page.getByRole('dialog');

  await test.step('it waits for the name', async () => {
    await expect(dialog.getByText(/right now 1 other person/)).toBeVisible();
    await dialog.getByLabel(/to confirm/).fill('Something else');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog.getByText('This is not the name of the workspace.')).toBeVisible();
  });

  await test.step('the owner goes on in a new, empty workspace', async () => {
    await dialog.getByLabel(/to confirm/).fill("Nora's workspace");
    await waitForWrite(page, rpc('delete_workspace'), () =>
      dialog.getByRole('button', { name: 'Delete', exact: true }).click(),
    );
    await expect(page.getByText("Nora's workspace has been deleted.")).toBeVisible();
    await expect(page).toHaveURL('/board');
    await openMembers(page);
    await expect(page.getByText(owner.email)).toBeVisible();
    await page.reload();
    await expect(page.getByText(owner.email)).toBeVisible();
  });

  await test.step('the member reads why the board has changed', async () => {
    // What the browser sends when the user comes back to the tab.
    await guestPage.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(
      guestPage.getByText(/You no longer have access to Nora's workspace/),
    ).toBeVisible();
    await expect(switcher(guestPage)).toBeHidden();
  });
});

test('a switch to a workspace of somebody else closes the settings', async ({ page, browser }) => {
  const owner = await signUp(page);
  confirmAddress(owner.email);
  const { page: guestPage } = await joinedGuest(page, browser);
  await switcher(guestPage).selectOption({ label: "Gina's workspace" });
  await openSettings(guestPage);
  await switcher(guestPage).selectOption({ label: "Nora's workspace" });

  await expect(guestPage).toHaveURL('/board');
  await expect(guestPage.getByRole('heading', { name: 'Workspace settings' })).toBeHidden();
});

test('an owner withdraws an invitation', async ({ page }) => {
  const owner = await signUp(page);
  confirmAddress(owner.email);
  const email = `typo.${uniqueText('x').replace(/\W/g, '')}@example.com`.toLowerCase();
  await openMembers(page);
  await expect(page.getByText('No invitation is waiting for an answer.')).toBeVisible();
  await invite(page, email);
  await page.getByRole('button', { name: `Withdraw the invitation for ${email}` }).click();
  await waitForWrite(page, rpc('revoke_invitation'), () =>
    page.getByRole('dialog').getByRole('button', { name: 'Withdraw', exact: true }).click(),
  );
  await expect(page.getByText('No invitation is waiting for an answer.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No invitation is waiting for an answer.')).toBeVisible();
});
