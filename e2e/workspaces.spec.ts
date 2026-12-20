import { Browser, expect, Page, test } from '@playwright/test';
import { signUp, TestUser } from './support/auth';
import { createTask, taskCard } from './support/board';
import { uniqueText } from './support/test-data';
import { waitForWrite } from './support/wait-for-write';

const rpc = (name: string) => ({ method: 'POST' as const, path: `/rest/v1/rpc/${name}` });

/** A second person with a browser of their own. */
async function newPerson(browser: Browser): Promise<{ page: Page; user: TestUser }> {
  const page = await (await browser.newContext()).newPage();
  const user = await signUp(page, 'Gina');
  return { page, user };
}

async function openMembers(page: Page): Promise<void> {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /^Members/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeVisible();
}

async function invite(page: Page, email: string): Promise<void> {
  await page.getByLabel('Email address').fill(email);
  await waitForWrite(page, rpc('invite_member'), () =>
    page.getByRole('button', { name: 'Invite', exact: true }).click(),
  );
  await expect(page.getByLabel('Email address')).toHaveValue('');
}

test('an invited person joins, shares the board, and loses it when removed', async ({
  page,
  browser,
}) => {
  const owner = await signUp(page);
  const { page: guestPage, user: guest } = await newPerson(browser);
  const title = uniqueText('Shared work');
  const ownTitle = uniqueText('Private work');
  const switcher = guestPage.getByRole('combobox', { name: 'Workspace' });

  await test.step('the owner has a task and invites the guest', async () => {
    await page.goto('/board');
    await createTask(page, { title, assignee: owner.fullName, subtask: 'First step' });
    await openMembers(page);
    await invite(page, guest.email);
  });

  await test.step('the guest sees the invitation, but nothing of the board yet', async () => {
    await guestPage.goto('/board');
    await createTask(guestPage, {
      title: ownTitle,
      assignee: guest.fullName,
      subtask: 'Mine',
    });
    await expect(taskCard(guestPage, 'To do', ownTitle)).toBeVisible();
    await expect(taskCard(guestPage, 'To do', title)).toBeHidden();
    await expect(switcher).toBeHidden();
    await expect(
      guestPage.getByRole('link', { name: 'Members 1 open invitation', exact: true }),
    ).toBeVisible();
  });

  await test.step('the guest accepts and is on the shared board', async () => {
    await openMembers(guestPage);
    await waitForWrite(guestPage, rpc('accept_invitation'), () =>
      guestPage.getByRole('button', { name: /^Accept/ }).click(),
    );
    await expect(guestPage).toHaveURL('/board');
    await expect(taskCard(guestPage, 'To do', title)).toBeVisible();
    await expect(taskCard(guestPage, 'To do', ownTitle)).toBeHidden();
  });

  await test.step('the choice of the workspace stays after a reload, and can be changed', async () => {
    await guestPage.reload();
    await expect(taskCard(guestPage, 'To do', title)).toBeVisible();
    await switcher.selectOption({ label: "Gina's workspace" });
    await expect(taskCard(guestPage, 'To do', ownTitle)).toBeVisible();
    await expect(taskCard(guestPage, 'To do', title)).toBeHidden();
    await switcher.selectOption({ label: "Nora's workspace" });
    await expect(taskCard(guestPage, 'To do', title)).toBeVisible();
  });

  const sharedTask = uniqueText('With the guest');

  await test.step('the owner assigns a task to the guest', async () => {
    await page.reload();
    await page.getByRole('navigation').getByRole('link', { name: 'Board' }).click();
    await createTask(page, { title: sharedTask, assignee: guest.fullName, subtask: 'Together' });
    await openMembers(page);
  });

  await test.step('the owner removes the guest', async () => {
    await page.getByRole('button', { name: `Remove ${guest.fullName}` }).click();
    await waitForWrite(page, rpc('remove_member'), () =>
      page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click(),
    );
    await expect(page.getByRole('button', { name: `Remove ${guest.fullName}` })).toBeHidden();
  });

  // Without a reload: the lists of this tab were loaded while the guest was a member.
  await test.step('the task drops the guest and can be saved', async () => {
    const dialog = page.getByRole('dialog');
    await page.getByRole('navigation').getByRole('link', { name: 'Board' }).click();
    await taskCard(page, 'To do', sharedTask).click();
    await expect(dialog.getByRole('heading', { name: sharedTask })).toBeVisible();
    await expect(dialog.getByText(guest.fullName)).toBeHidden();
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Title *', { exact: true }).fill(`${sharedTask} alone`);
    await waitForWrite(page, rpc('update_task_with_contacts'), () =>
      page.getByRole('button', { name: 'Ok', exact: true }).click(),
    );
  });

  await test.step('the guest is back in their own workspace', async () => {
    await guestPage.reload();
    await expect(taskCard(guestPage, 'To do', ownTitle)).toBeVisible();
    await expect(taskCard(guestPage, 'To do', title)).toBeHidden();
    await expect(switcher).toBeHidden();
  });
});

test('a member declines one invitation, and leaves after accepting another', async ({
  page,
  browser,
}) => {
  const owner = await signUp(page);
  const { page: guestPage, user: guest } = await newPerson(browser);

  await test.step('decline', async () => {
    await openMembers(page);
    await invite(page, guest.email);
    await guestPage.reload();
    await openMembers(guestPage);
    await waitForWrite(guestPage, rpc('decline_invitation'), () =>
      guestPage.getByRole('button', { name: /^Decline/ }).click(),
    );
    await expect(guestPage.getByRole('heading', { name: 'Invitations for you' })).toBeHidden();
  });

  await test.step('accept the next one, then leave', async () => {
    await invite(page, guest.email);
    await guestPage.reload();
    await waitForWrite(guestPage, rpc('accept_invitation'), () =>
      guestPage.getByRole('button', { name: /^Accept/ }).click(),
    );
    await openMembers(guestPage);
    await expect(guestPage.getByText(owner.email)).toBeVisible();
    await guestPage.getByRole('button', { name: 'Leave this workspace' }).click();
    await waitForWrite(guestPage, rpc('leave_workspace'), () =>
      guestPage.getByRole('dialog').getByRole('button', { name: 'Leave', exact: true }).click(),
    );
    await expect(guestPage.getByText(/^You have left/)).toBeVisible();
    await expect(guestPage.getByText(owner.email)).toBeHidden();
    await expect(guestPage.getByText(guest.email)).toBeVisible();
  });
});

test('an owner without a confirmed address reads how to confirm it', async ({ page }) => {
  await signUp(page, 'Nora', { isProven: false });
  await openMembers(page);
  await page.getByLabel('Email address').fill('someone@example.com');
  await page.getByRole('button', { name: 'Invite', exact: true }).click();

  await expect(page.getByText(/Your email address is not confirmed yet/)).toBeVisible();
  await expect(page.getByLabel('Email address')).toHaveValue('someone@example.com');
  await page.getByRole('link', { name: 'Confirm your address' }).click();
  await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
});
