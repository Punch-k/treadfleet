import { describe, expect, it } from 'vitest';
import { newItemsFromCatalog, parseSupplierCsv, splitCsvLine } from './catalog';
import type { PriceItem } from './types';

const prices = [
  { id: 'a', code: 'T-11R-STEER', kind: 'tire', description: '11R22.5 16-ply steer', size: '11R22.5', unit: 'each', priceCents: 61200, aliases: ['steer'], taxable: true },
  { id: 'b', code: 'T-11R-DRIVE', kind: 'tire', description: '11R22.5 16-ply drive', size: '11R22.5', unit: 'each', priceCents: 59000, aliases: ['drive'], taxable: true },
  { id: 'c', code: 'T-295', kind: 'tire', description: '295/75R22.5 trailer', size: '295/75R22.5', unit: 'each', priceCents: 42000, aliases: [], taxable: true },
  { id: 'd', code: 'VS-1', kind: 'fee', description: 'Valve stem', unit: 'each', priceCents: 1500, aliases: [], taxable: true },
] as unknown as PriceItem[];

describe('supplier catalogue import', () => {
  it('splits quoted CSV cells', () => {
    expect(splitCsvLine('"Steer, 16 ply","1,234.50",x')).toEqual(['Steer, 16 ply', '1,234.50', 'x']);
    expect(splitCsvLine('a;"b ""c""";d', ';')).toEqual(['a', 'b "c"', 'd']);
  });
  it('matches by code, then size + words; reports the rest', () => {
    const csv = 'SKU,Description,Size,Dealer Net\nt-11r-steer,Long haul steer,11R22.5,$402.10\nX9,Regional drive tire,11R22.5,"389.00"\nZ1,Trailer tire,295/75R22.5,301\nQ7,Wiper blade,,12.5\nbad row,,,\n';
    const r = parseSupplierCsv(csv, prices);
    expect(r.matched.map(m => [m.priceItemId, m.costCents])).toEqual([['a', 40210], ['b', 38900], ['c', 30100]]);
    expect(r.unmatched.map(u => u.description)).toEqual(['Wiper blade']);
    expect(r.errors).toHaveLength(1);
  });
  it('reads French semicolon files with decimal commas and sizes inside the description', () => {
    const r = parseSupplierCsv('Article;Produit;Prix net\nVS-1;Tige de valve;3,25\nP2;Pneu 295/75R22.5 remorque;299,99', prices);
    expect(r.matched.map(m => [m.priceItemId, m.costCents])).toEqual([['d', 325], ['c', 29999]]);
  });
  it('turns unmatched rows into new items with markup', () => {
    const items = newItemsFromCatalog([{ code: 'Q7', description: 'Wiper blade', costCents: 1000, line: 5 }, { size: '445/50R22.5', description: 'Wide base', costCents: 50000, line: 6 }], 30);
    expect(items.map(i => [i.code, i.kind, i.priceCents])).toEqual([['Q7', 'service', 1300], ['SUP-6', 'tire', 65000]]);
  });
});

import { parseStockCsv } from './catalog';
describe('stock count import', () => {
  it('matches by code or unique size, defaults location to Shop, reports problems', () => {
    const r = parseStockCsv('Code,Location,Qty,Min\nT-11R-STEER,Truck 2,6,4\n295/75R22.5,,10,\n11R22.5,Shop,3,\nNOPE,Shop,1,\nVS-1,Shop,-2,', prices);
    expect(r.rows).toEqual([{ priceItemId: 'a', location: 'Truck 2', qty: 6, min: 4 }, { priceItemId: 'c', location: 'Shop', qty: 10, min: undefined }]);
    expect(r.errors).toHaveLength(3);   // ambiguous size, unknown code, negative qty
  });
});
