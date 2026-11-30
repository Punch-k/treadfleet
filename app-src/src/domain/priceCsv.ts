// Price list CSV: code,kind,description,size,unit,price,aliases (aliases separated by |). Header row optional.
import type { PriceItem } from './types';
import { uid } from './lines';

export function parsePriceCsv(text: string): { items: PriceItem[]; errors: string[] } {
  const rows = text.split(/\r?\n/).map(r => r.trim()).filter(Boolean);
  const errors: string[] = []; const items: PriceItem[] = [];
  const cells = (r: string) => (r.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim()).slice(0, 7);
  rows.forEach((r, i) => {
    const c = cells(r);
    if (i === 0 && /code/i.test(c[0])) return;
    const [code, kind, description, size, unit, price, aliases] = c;
    const cents = Math.round(parseFloat((price ?? '').replace(/[$\s]/g, '')) * 100);
    if (!code || !description || !['tire', 'labour', 'service', 'fee', 'credit'].includes(kind) || !Number.isFinite(cents) || cents < 0) { errors.push(`Row ${i + 1}: ${r.slice(0, 60)}`); return; }
    items.push({ id: uid('p'), code, kind: kind as PriceItem['kind'], description, size: size || undefined, unit: (['each', 'hour', 'job'].includes(unit) ? unit : 'each') as PriceItem['unit'], priceCents: cents, aliases: (aliases ?? '').split('|').map(a => a.trim()).filter(Boolean), taxable: true });
  });
  return { items, errors };
}
