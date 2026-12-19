import { Locator, Page } from '@playwright/test';
import { nextWeek } from './test-data';
import { waitForForm } from './wait-for-form';
import { waitForWrite } from './wait-for-write';

export type ColumnTitle = 'To do' | 'In progress' | 'Awaiting feedback' | 'Done';

export function column(page: Page, title: ColumnTitle): Locator {
  return page.getByRole('region', { name: title, exact: true });
}

/** The card of a task, found by its title inside a column. */
export function taskCard(page: Page, columnTitle: ColumnTitle, taskTitle: string): Locator {
  return column(page, columnTitle).getByRole('heading', { name: taskTitle });
}

/** Moves a task by the way the layout offers: drag and drop on desktop, the menu on mobile. */
export async function moveTask(
  page: Page,
  taskTitle: string,
  move: { from: ColumnTitle; to: ColumnTitle; isMobile: boolean },
): Promise<void> {
  await waitForWrite(page, { method: 'PATCH', path: '/rest/v1/tasks' }, async () => {
    if (move.isMobile) {
      await page.getByRole('button', { name: `Move ${taskTitle} to another column` }).click();
      await page.getByRole('button', { name: move.to, exact: true }).click();
      return;
    }
    await taskCard(page, move.from, taskTitle).dragTo(column(page, move.to));
  });
}

/**
 * "Add task" opens a dialog on desktop and a page on mobile; the form is the same.
 * Exact names only: a card's move button contains its task's title, which can be any text.
 */
export async function createTask(
  page: Page,
  task: { title: string; assignee: string; subtask: string },
): Promise<void> {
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
  await page.getByLabel('Subtasks', { exact: true }).fill(task.subtask);
  await page.getByLabel('Subtasks', { exact: true }).press('Enter');
  await waitForWrite(page, { method: 'POST', path: '/rest/v1/rpc/create_task_with_contacts' }, () =>
    page.getByRole('button', { name: 'Create Task', exact: true }).click(),
  );
}
