import { expect, Locator, test } from '@playwright/test';
import { signUp } from './support/auth';
import { column, createTask, moveTask, taskCard } from './support/board';
import { uniqueText } from './support/test-data';
import { waitForForm } from './support/wait-for-form';
import { waitForWrite } from './support/wait-for-write';

const SUBTASK = 'Write the agenda';

test('a user creates a task, moves it, finishes its subtask and deletes it', async ({
  page,
  isMobile,
}) => {
  const user = await signUp(page);
  const title = uniqueText('Plan the review');
  const otherTitle = uniqueText('Book the room');
  await page.goto('/board');

  await test.step('create it, and a second one that stays', async () => {
    await createTask(page, { title, assignee: user.fullName, subtask: SUBTASK });
    await expect(taskCard(page, 'To do', title)).toBeVisible();
    await createTask(page, { title: otherTitle, assignee: user.fullName, subtask: SUBTASK });
    await expect(taskCard(page, 'To do', otherTitle)).toBeVisible();
  });

  await test.step('move it to another column', async () => {
    await moveTask(page, title, { from: 'To do', to: 'In progress', isMobile });
    await page.reload();
    await expect(taskCard(page, 'In progress', title)).toBeVisible();
    await expect(taskCard(page, 'To do', title)).toBeHidden();
  });

  const dialog = page.getByRole('dialog');
  const subtask = dialog.getByRole('button', { name: SUBTASK });

  await test.step('finish the subtask', async () => {
    await taskCard(page, 'In progress', title).click();
    await expect(dialog.getByText(user.fullName)).toBeVisible();
    await expect(subtask).toHaveAttribute('aria-pressed', 'false');
    await waitForWrite(page, { method: 'PATCH', path: '/rest/v1/tasks' }, () => subtask.click());
    await page.reload();
    await taskCard(page, 'In progress', title).click();
    await expect(subtask).toHaveAttribute('aria-pressed', 'true');
  });

  await test.step('delete it', async () => {
    await waitForWrite(page, { method: 'DELETE', path: '/rest/v1/tasks' }, () =>
      dialog.getByRole('button', { name: 'Delete', exact: true }).click(),
    );
    await page.reload();
    // The other task shows that the board has loaded; an empty board would prove nothing.
    await expect(taskCard(page, 'To do', otherTitle)).toBeVisible();
    await expect(taskCard(page, 'In progress', title)).toBeHidden();
  });
});

test('the lists of the task form open in full view on a low screen', async ({ page, isMobile }) => {
  const user = await signUp(page);
  await page.setViewportSize({ width: isMobile ? 375 : 1440, height: 650 });
  await page.goto('/board');
  await column(page, 'To do').getByRole('button', { name: 'Add task', exact: true }).click();
  await waitForForm(page.getByRole('button', { name: 'Medium', exact: true }));

  const lastCategory = page.getByRole('button', { name: 'Technical Task', exact: true });
  const contact = page.getByRole('checkbox', { name: user.fullName });

  // A real click would scroll to the option itself, so the test asks what is on the screen.
  await page.getByLabel('Category *', { exact: true }).click();
  await expect.poll(() => isOnTop(lastCategory)).toBe(true);
  await lastCategory.click();

  await page.getByLabel('Assigned to', { exact: true }).click();
  await expect.poll(() => isOnTop(contact)).toBe(true);
});

/** Whether the user sees the bottom of an element: not cut off by its form, not below a bar. */
function isOnTop(element: Locator): Promise<boolean> {
  return element.evaluate((node) => {
    const { left, width, bottom } = node.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, bottom - 2);
    return hit !== null && node.contains(hit);
  });
}
