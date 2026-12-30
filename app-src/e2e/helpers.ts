import { expect, type Page } from '@playwright/test';

/** Open the sample shop with a clean browser profile and collect page errors. */
export async function sampleShop(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto('./');
  await page.getByRole('button', { name: /Explore a sample shop/ }).click();
  await expect(page.locator('.topbar')).toBeVisible();
  return errors;
}

export const csvFile = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
