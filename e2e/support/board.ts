import { Locator, Page } from '@playwright/test';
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
