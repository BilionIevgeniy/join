import { expect, Page, test } from '@playwright/test';
import { signUp } from './support/auth';
import { createTask, taskCard } from './support/board';
import { uniqueText } from './support/test-data';
import { waitForForm } from './support/wait-for-form';
import { waitForWrite } from './support/wait-for-write';

const UPDATE_TASK = '/rest/v1/rpc/update_task_with_contacts';
const SUBTASK = 'Write the agenda';

const titleField = (page: Page) => page.getByLabel('Title *', { exact: true });
const ok = (page: Page) => page.getByRole('button', { name: 'Ok', exact: true });

async function openEditForm(page: Page): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  await waitForForm(ok(page));
}

async function saveTitle(page: Page, title: string): Promise<void> {
  await titleField(page).fill(title);
  await waitForWrite(page, { method: 'POST', path: UPDATE_TASK }, () => ok(page).click());
}

test('a save does not overwrite a change made since the form was opened', async ({
  page,
  context,
}) => {
  const user = await signUp(page);
  const title = uniqueText('Prepare the demo');
  const othersTitle = uniqueText('Renamed elsewhere');
  const ownTitle = uniqueText('Renamed here');
  const finalTitle = uniqueText('Renamed after the reload');
  await page.goto('/board');
  await createTask(page, { title, assignee: user.fullName, subtask: SUBTASK });

  await test.step('open the form, and change the task in a second tab', async () => {
    await taskCard(page, 'To do', title).click();
    await openEditForm(page);
    const other = await context.newPage();
    await other.goto('/board');
    await taskCard(other, 'To do', title).click();
    await openEditForm(other);
    await saveTitle(other, othersTitle);
    await other.close();
  });

  await test.step('the save is refused and the input stays', async () => {
    await titleField(page).fill(ownTitle);
    const refused = page.waitForResponse((r) => new URL(r.url()).pathname === UPDATE_TASK);
    await ok(page).click();
    expect((await refused).status()).toBe(409);
    await expect(page.getByRole('alert')).toContainText(
      'This task has changed since you opened it',
    );
    await expect(titleField(page)).toHaveValue(ownTitle);
  });

  await test.step('the reload shows the other change, and the next save works', async () => {
    await page.getByRole('button', { name: 'Reload task' }).click();
    await expect(titleField(page)).toHaveValue(othersTitle);
    await saveTitle(page, finalTitle);
    await page.reload();
    await expect(taskCard(page, 'To do', finalTitle)).toBeVisible();
  });
});

test('ticking a subtask and editing right after it is no conflict', async ({ page }) => {
  const user = await signUp(page);
  const title = uniqueText('Tick and edit');
  const renamed = uniqueText('Ticked and edited');
  await page.goto('/board');
  await createTask(page, { title, assignee: user.fullName, subtask: SUBTASK });
  await taskCard(page, 'To do', title).click();

  // Not waited for: the form opens while the tick is still on its way.
  await page.getByRole('dialog').getByRole('button', { name: SUBTASK }).click();
  await openEditForm(page);
  await saveTitle(page, renamed);

  await page.reload();
  await taskCard(page, 'To do', renamed).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: SUBTASK })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
