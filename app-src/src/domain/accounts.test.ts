import { describe, expect, it } from 'vitest';
import { buildStatement, monthRange, poProblem, priceFor, priceListFor, statementCsv, termsDays } from './accounts';
import type { Fleet, Job, PriceItem } from './types';
import type { Payment } from './fleet';

const fleet: Fleet = { id: 'f1', name: 'Northline', poRequired: true, poPattern: '^NL-\\d+$', termsDays: 45, contractPrices: { tire: 55000 } };
const tire: PriceItem = { id: 'tire', kind: 'tire', code: 'T1', description: '11R22.5', priceCents: 61200, taxable: true, aliases: [], size: '11R22.5', unit: 'each' } as unknown as PriceItem;
const lab: PriceItem = { id: 'lab', kind: 'labour', code: 'L', description: 'Labour', priceCents: 12600, taxable: true, aliases: [], unit: 'hour' } as unknown as PriceItem;
const job = (id: string, sent: string, due: string, cents: number, extra: Partial<Job> = {}): Job => ({ id, number: 1, fleetId: 'f1', type: 'shop', status: 'sent', province: 'AB', createdAt: sent, photos: [], lines: [{ id: 'l', description: 'x', qty: 1, unitPriceCents: cents, taxable: false }], torque: [], history: [], invoiceNo: `INV-${id}`, sentAt: sent, dueAt: due, ...extra } as Job);

describe('national accounts', () => {
  it('applies contract prices only where the fleet has one', () => {
    expect(priceFor(tire, fleet)).toBe(55000);
    expect(priceFor(lab, fleet)).toBe(12600);
    expect(priceFor(tire, null)).toBe(61200);
    const list = priceListFor([tire, lab], fleet);
    expect(list.map(i => i.priceCents)).toEqual([55000, 12600]);
    expect(priceListFor([tire], { ...fleet, contractPrices: {} })[0]).toBe(tire);
  });
  it('reads terms from the setting, then old "Net N" notes, then 30', () => {
    expect(termsDays(fleet)).toBe(45);
    expect(termsDays({ ...fleet, termsDays: undefined, notes: 'Net 60, call first' })).toBe(60);
    expect(termsDays(undefined)).toBe(30);
  });
  it('enforces PO rules', () => {
    expect(poProblem(fleet, '')).toBe('missing');
    expect(poProblem(fleet, 'X1')).toBe('format');
    expect(poProblem(fleet, 'NL-42')).toBeNull();
    expect(poProblem({ ...fleet, poRequired: false, poPattern: undefined }, '')).toBeNull();
    expect(poProblem({ ...fleet, poPattern: '([' }, 'anything')).toBeNull();
  });
  it('builds a monthly statement with opening, running balance, closing and aging', () => {
    const jobs = [
      job('a', '2026-10-05T12:00:00Z', '2026-10-20T12:00:00Z', 100000),   // before Nov, 41 days late at Dec 1 -> 31-60
      job('b', '2026-11-10T12:00:00Z', '2026-12-25T12:00:00Z', 50000),    // in Nov, not yet due -> current
      job('c', '2026-11-12T12:00:00Z', '2026-11-20T12:00:00Z', 20000),    // in Nov, paid in Nov
      job('d', '2026-11-15T12:00:00Z', '2026-12-30T12:00:00Z', 9999, { fleetId: 'other' }),
      job('e', '2026-11-16T12:00:00Z', '2026-12-30T12:00:00Z', 7777, { sentAt: undefined }),
    ];
    const pays: Payment[] = [
      { id: 'p1', jobId: 'a', at: '2026-10-30T12:00:00Z', amountCents: 40000, method: 'eft', ref: 'EFT1' },
      { id: 'p2', jobId: 'c', at: '2026-11-20T12:00:00Z', amountCents: 20000, method: 'card', ref: 'pi_1' },
    ];
    const [from, to] = monthRange(2026, 10);
    const s = buildStatement(fleet, jobs, pays, from, to);
    expect(s.openingCents).toBe(60000);
    expect(s.lines.map(l => [l.kind, l.ref, l.balanceCents])).toEqual([['invoice', 'INV-b', 110000], ['invoice', 'INV-c', 130000], ['payment', 'pi_1', 110000]]);
    expect(s.closingCents).toBe(110000);
    expect(s.aging).toEqual({ current: 50000, d1_30: 0, d31_60: 60000, d61_90: 0, d90: 0 });
    expect(s.aging.current + s.aging.d1_30 + s.aging.d31_60 + s.aging.d61_90 + s.aging.d90).toBe(s.closingCents);
    const csv = statementCsv(s);
    expect(csv.split('\n')[1]).toContain('Opening balance');
    expect(csv).toContain('INV-b');
    expect(statementCsv({ ...s, lines: [{ ...s.lines[0], detail: '=HYPERLINK("x")' }] })).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
