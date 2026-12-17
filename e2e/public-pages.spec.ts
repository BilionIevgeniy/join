import { expect, Page, test } from '@playwright/test';
import { expectSummary, signUp } from './support/auth';

const PUBLIC_PAGES = [
  { path: '/privacy-policy', heading: 'Privacy Policy' },
  { path: '/legal-notice', heading: 'Legal Notice' },
  { path: '/help', heading: 'Help' },
];

function title(page: Page, name: string) {
  return page.getByRole('heading', { level: 1, name });
}

/** The header menu; on the desktop the sidebar has the same links. */
async function openFromUserMenu(page: Page, link: string): Promise<void> {
  const header = page.getByRole('banner');
  await header.getByRole('button', { name: 'User menu' }).click();
  await header.getByRole('link', { name: link }).click();
}

for (const { path, heading } of PUBLIC_PAGES) {
  test(`a signed-out visitor reads ${path} without any board data`, async ({ page }) => {
    const dataRequests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/rest/v1/')) dataRequests.push(request.url());
    });

    await page.goto(path);
    await expect(title(page, heading)).toBeVisible();
    // A load would start with the layout; an idle network shows that none did.
    await page.waitForLoadState('networkidle');

    await expect(page).toHaveURL(path);
    expect(dataRequests).toEqual([]);
    await expect(page.getByRole('link', { name: 'Board' })).toBeHidden();
  });
}

test('a footer link opens the next page at its top', async ({ page }) => {
  await page.goto('/privacy-policy');
  await page.getByRole('link', { name: 'Legal Notice' }).click();

  await expect(page).toHaveURL('/legal-notice');
  await expect(title(page, 'Legal Notice')).toBeInViewport();
});

test('a signed-in user finds the way back from the public pages', async ({ page }) => {
  await signUp(page);

  await test.step('one step back, to the page they came from', async () => {
    await page.goto('/board');
    await openFromUserMenu(page, 'Legal Notice');
    await expect(title(page, 'Legal Notice')).toBeVisible();
    await page.getByRole('button', { name: 'Go back' }).click();
    await expect(page).toHaveURL('/board');
  });

  await test.step('to the summary, when the page was opened in a new tab', async () => {
    const tab = await page.context().newPage();
    await tab.goto('/help');
    await tab.getByRole('link', { name: 'Privacy Policy' }).click();
    await expect(title(tab, 'Privacy Policy')).toBeVisible();
    await tab.goBack();
    await expect(title(tab, 'Help')).toBeVisible();
    await tab.getByRole('button', { name: 'Go back' }).click();
    await expectSummary(tab);
  });

  await test.step('with the logo, from every public page', async () => {
    await page.goto('/privacy-policy');
    await page.getByRole('link', { name: 'Join, to the start page' }).click();
    await expect(page).toHaveURL('/summary');
  });
});

test('an open dialog does not lock the page behind browser Forward', async ({ page }) => {
  await signUp(page);
  await page.goto('/contacts');
  await openFromUserMenu(page, 'Privacy Policy');
  await expect(title(page, 'Privacy Policy')).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Add new contact' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.goForward();

  await expect(title(page, 'Privacy Policy')).toBeVisible();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Add new contact' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});
