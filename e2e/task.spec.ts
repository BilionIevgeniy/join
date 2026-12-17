import { expect, Page, test } from '@playwright/test';
import { signUp } from './support/auth';
import { column, moveTask, taskCard } from './support/board';
import { nextWeek, uniqueText } from './support/test-data';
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
    await createTask(page, { title, assignee: user.fullName });
    await expect(taskCard(page, 'To do', title)).toBeVisible();
    await createTask(page, { title: otherTitle, assignee: user.fullName });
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

/**
 * "Add task" opens a dialog on desktop and a page on mobile; the form is the same.
 * Exact names only: a card's move button contains its task's title, which can be any text.
 */
async function createTask(page: Page, task: { title: string; assignee: string }): Promise<void> {
  await column(page, 'To do').getByRole('button', { name: 'Add task', exact: true }).click();
  await waitForForm(page.getByRole('button', { name: 'Medium', exact: true }));
  await page.getByLabel('Title *', { exact: true }).fill(task.title);
  await page.getByLabel('Due date *', { exact: true }).fill(nextWeek());
  await page.getByLabel('Category *', { exact: true }).click();
  await page.getByRole('button', { name: 'User Story', exact: true }).click();
  // A click opens the list, as a user does it.
  await page.getByLabel('Assigned to', { exact: true }).click();
  await page.getByLabel('Assigned to', { exact: true }).fill(task.assignee.split(' ')[1]);
  await page.getByRole('checkbox', { name: task.assignee }).check();
  await page.getByLabel('Assigned to', { exact: true }).press('Escape');
  await page.getByLabel('Subtasks', { exact: true }).fill(SUBTASK);
  await page.getByLabel('Subtasks', { exact: true }).press('Enter');
  await waitForWrite(page, { method: 'POST', path: '/rest/v1/rpc/create_task_with_contacts' }, () =>
    page.getByRole('button', { name: 'Create Task', exact: true }).click(),
  );
}
