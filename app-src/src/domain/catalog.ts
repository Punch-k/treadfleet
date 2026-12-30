// Supplier catalogue import: a vendor's price list (CSV from Excel or the supplier's portal) becomes that vendor's
// costs on your items. Rows are matched to your price list by code, then by tire size (+ words in the description).
import type { PriceItem } from './types';
import { uid } from './lines';

export interface CatalogRow { code?: string; size?: string; description: string; costCents: number; line: number }
export interface CatalogResult { matched: Array<{ priceItemId: string; costCents: number; row: CatalogRow }>; unmatched: CatalogRow[]; errors: string[] }

/** RFC 4180-ish CSV line split (quotes, doubled quotes, commas or semicolons). */
export function splitCsvLine(line: string, sep = ','): string[] {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const norm = (s?: string) => (s ?? '').toUpperCase().replace(/[\s-]/g, '');
const money = (s?: string) => { const n = parseFloat((s ?? '').replace(/[^\d.,-]/g, '').replace(/,(\d{2})$/, '.$1').replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const SIZE = /\b(\d{2,3}\/\d{2}R\d{2}(\.\d)?|\d{2}R\d{2}(\.\d)?)\b/i;

export function parseSupplierCsv(text: string, prices: PriceItem[]): CatalogResult {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  const res: CatalogResult = { matched: [], unmatched: [], errors: [] };
  if (!lines.length) return res;
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const head = splitCsvLine(lines[0], sep).map(h => h.toLowerCase());
  const find = (...names: RegExp[]) => head.findIndex(h => names.some(n => n.test(h)));
  let iCode = find(/^(code|sku|part|item|article|no\.?|#)/), iSize = find(/size|dimension|taille/), iDesc = find(/desc|name|product|produit/), iCost = find(/cost|net|dealer|price|prix|coût|cout/);
  const hasHeader = iCost >= 0 || iDesc >= 0;
  if (!hasHeader) { iCode = 0; iDesc = 1; iSize = -1; iCost = 2; }   // headerless: code, description, cost
  const byCode = new Map(prices.filter(p => p.code).map(p => [norm(p.code), p]));
  const tires = prices.filter(p => p.kind === 'tire');
  lines.slice(hasHeader ? 1 : 0).forEach((l, k) => {
    const c = splitCsvLine(l, sep); const line = k + (hasHeader ? 2 : 1);
    const description = (iDesc >= 0 ? c[iDesc] : '') || '';
    const code = iCode >= 0 ? c[iCode] || undefined : undefined;
    const size = (iSize >= 0 ? c[iSize] : '') || description.match(SIZE)?.[0] || undefined;
    const costCents = money(c[iCost]);
    if (!Number.isFinite(costCents) || costCents < 0 || (!description && !code)) { res.errors.push(`Row ${line}: ${l.slice(0, 60)}`); return; }
    const row: CatalogRow = { code, size, description: description || code!, costCents, line };
    let hit = code ? byCode.get(norm(code)) : undefined;
    if (!hit && size) {
      const same = tires.filter(t => norm(t.size) === norm(size));
      const words = description.toLowerCase();
      hit = same.length === 1 ? same[0] : same.find(t => t.aliases.some(a => words.includes(a.toLowerCase())) || words.includes(t.description.toLowerCase().replace(SIZE, '').trim()));
    }
    if (hit) res.matched.push({ priceItemId: hit.id, costCents, row }); else res.unmatched.push(row);
  });
  return res;
}

/** Unmatched supplier rows as new items on your price list, sell price = cost + markup. */
export function newItemsFromCatalog(rows: CatalogRow[], markupPct: number): PriceItem[] {
  return rows.map(r => ({ id: uid('p'), code: r.code || `SUP-${r.line}`, kind: r.size ? 'tire' : 'service', description: r.description, size: r.size, unit: 'each', priceCents: Math.round(r.costCents * (1 + markupPct / 100)), aliases: [], taxable: true }) as PriceItem);
}

/** Stock count / opening stock CSV: code-or-size, location, qty[, min]. Matches items like the supplier import. */
export interface StockRow { priceItemId: string; location: string; qty: number; min?: number }
export function parseStockCsv(text: string, prices: PriceItem[]): { rows: StockRow[]; errors: string[] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  const out = { rows: [] as StockRow[], errors: [] as string[] };
  if (!lines.length) return out;
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const head = splitCsvLine(lines[0], sep).map(h => h.toLowerCase());
  const col = (re: RegExp) => head.findIndex(h => re.test(h));
  const iItem = col(/code|sku|item|article|size|taille/), iLoc = col(/loc|truck|camion|where|emplacement/), iQty = col(/qty|quantity|count|on hand|quantit/), iMin = col(/min|reorder/);
  if (iItem < 0 || iQty < 0) { out.errors.push('Need an item (code or size) column and a quantity column.'); return out; }
  const byCode = new Map(prices.filter(p => p.code).map(p => [norm(p.code), p]));
  lines.slice(1).forEach((l, k) => {
    const c = splitCsvLine(l, sep); const raw = c[iItem] ?? '';
    const hit = byCode.get(norm(raw)) ?? (() => { const same = prices.filter(p => p.kind === 'tire' && norm(p.size) === norm(raw)); return same.length === 1 ? same[0] : undefined; })();
    const qty = Number(c[iQty]); const min = iMin >= 0 && c[iMin] !== '' ? Number(c[iMin]) : undefined;
    const location = (iLoc >= 0 ? c[iLoc] : '') || 'Shop';
    if (!hit) { out.errors.push(`Row ${k + 2}: "${raw}" is not on your price list`); return; }
    if (!Number.isInteger(qty) || qty < 0 || qty > 100000 || (min !== undefined && (!Number.isInteger(min) || min < 0)) || location.length > 60) { out.errors.push(`Row ${k + 2}: bad quantity or location`); return; }
    out.rows.push({ priceItemId: hit.id, location, qty, min });
  });
  return out;
}
