import { expect, test } from '@playwright/test';
import { csvFile, sampleShop } from './helpers';

test('every office page opens without errors', async ({ page }) => {
  const errors = await sampleShop(page);
  const routes = ['#/', '#/dispatch', '#/inbox', '#/jobs', '#/quotes', '#/maintenance', '#/fleets', '#/units', '#/tires', '#/assets', '#/drivers', '#/fuel', '#/fleet-analytics', '#/invoices', '#/inventory', '#/purchasing', '#/value', '#/reports', '#/compliance', '#/team', '#/prices', '#/integrations', '#/settings', '#/help'];
  for (const r of routes) {
    await page.goto(`./${r}`);
    await expect(page.locator('.content')).toBeVisible();
    await expect(page.getByText(/Something went wrong|Unexpected Application Error/)).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('import customers and units from a CSV', async ({ page }) => {
  await sampleShop(page);
  await page.goto('./#/fleets');
  await page.getByRole('button', { name: 'Import customers' }).click();
  await page.locator('input[type=file]').setInputFiles(csvFile('c.csv', 'Customer,Email,Unit,Type,Year\nE2E Haulage,ap@e2e.example,E-1,Tractor,2022\nE2E Haulage,,E-2,Reefer trailer,\n'));
  await expect(page.getByText('New customers')).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText(/Imported: 1 new customers, 2 new units/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('E2E Haulage').first()).toBeVisible();
});

test('supplier price list import updates costs', async ({ page }) => {
  await sampleShop(page);
  await page.goto('./#/purchasing');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import price list' }).first().click();
  const prices = await page.evaluate(() => { const k = Object.keys(localStorage).find(x => (localStorage.getItem(x) ?? '').includes('"prices"'))!; const s = JSON.parse(localStorage.getItem(k)!); return ((s.state ?? s).prices as Array<{ code: string; kind: string }>).filter(p => p.kind === 'tire').slice(0, 2).map(p => p.code); });
  (await chooser).setFiles(csvFile('p.csv', `SKU,Description,Dealer Net\n${prices[0]},A,$301.00\n${prices[1]},B,299.5\nZZZ,Unknown thing,10\n`));
  await expect(page.getByText(/2 items matched to your price list, 1 not on your list/)).toBeVisible();
  await page.getByRole('button', { name: 'Update costs' }).click();
  await expect(page.getByText(/2 costs updated/)).toBeVisible();
});

test('new purchase order and its PDF', async ({ page }) => {
  await sampleShop(page);
  await page.goto('./#/purchasing');
  await page.getByRole('button', { name: 'New PO' }).click();
  const drawer = page.locator('.drawer');
  await drawer.getByLabel('Item').selectOption({ index: 1 });
  await drawer.getByRole('button', { name: 'Add', exact: true }).click();
  await drawer.getByRole('button', { name: 'Create draft PO' }).click();
  await expect(page.getByText('Draft').first()).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF' }).first().click();
  expect((await dl).suggestedFilename()).toMatch(/^PO-\d+\.pdf$/);
});

test('fleet statement downloads as PDF and CSV', async ({ page }) => {
  await sampleShop(page);
  await page.goto('./#/fleets');
  await page.locator('tbody tr').first().click();
  await page.getByRole('tab', { name: /Account/ }).or(page.getByRole('button', { name: /^Account/ })).first().click();
  for (const [btn, ext] of [['Statement PDF', 'pdf'], ['CSV', 'csv']] as const) {
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: btn, exact: true }).click();
    expect((await dl).suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`));
  }
});
