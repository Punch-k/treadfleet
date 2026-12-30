import { expect, test } from '@playwright/test';
import { sampleShop } from './helpers';

test('technician can open a job and start it', async ({ page, isMobile }) => {
  await sampleShop(page);
  if (isMobile) await page.locator('.burger').click();
  await page.getByRole('button', { name: 'Tech app' }).click();
  await page.locator('a[href^="#/jobs/"]').first().click();
  const start = page.getByRole('button', { name: 'Start job' });
  if (await start.count()) { await start.click(); await expect(page.getByText(/^Started/)).toBeVisible(); }
  await expect(page.getByText(/Something went wrong/)).toHaveCount(0);
});

test('fleet customer sees the portal', async ({ page, isMobile }) => {
  await sampleShop(page);
  if (isMobile) await page.locator('.burger').click();
  await page.getByRole('button', { name: 'Fleet portal' }).click();
  await expect(page.getByRole('main').getByRole('button', { name: /Request service/ })).toBeVisible();
});

test('phone: no sideways scrolling on the main pages', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only');
  await sampleShop(page);
  for (const r of ['#/', '#/jobs', '#/fleets', '#/purchasing', '#/invoices', '#/settings']) {
    await page.goto(`./${r}`);
    await expect(page.locator('.content')).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, r).toBeLessThanOrEqual(1);
  }
});
