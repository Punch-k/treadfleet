import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { sampleShop } from './helpers';

// Serious/critical accessibility problems (WCAG 2.1 A/AA) on the main screens. Colour contrast is reported separately.
for (const r of ['#/', '#/jobs', '#/dispatch', '#/fleets', '#/invoices', '#/purchasing', '#/inventory', '#/settings']) {
  test(`accessibility ${r}`, async ({ page }) => {
    await sampleShop(page);
    await page.goto(`./${r}`);
    await expect(page.locator('.content')).toBeVisible();
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).disableRules(['color-contrast']).analyze();
    const bad = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`);
    expect(bad, r).toEqual([]);
  });
}
