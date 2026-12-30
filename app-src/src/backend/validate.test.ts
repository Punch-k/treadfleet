import { describe, expect, it } from 'vitest';
import { validateRows, ValidationError } from './validate';

describe('row validation before sending', () => {
  it('passes good rows and unknown tables', () => {
    expect(() => validateRows('fleets', [{ name: 'Northline', ap_email: 'ap@x.ca', terms_days: 30, extra: 1 }])).not.toThrow();
    expect(() => validateRows('casings', [{ anything: true }])).not.toThrow();
  });
  it('explains the first problem in plain words, EN and FR', () => {
    expect(() => validateRows('fleets', [{ name: '  ' }])).toThrow(/Fleet.*name is required/);
    expect(() => validateRows('units', [{ number: 'T-9', vin: 'BADVIN' }])).toThrow('Unit "T-9": the VIN is not valid.');
    expect(() => validateRows('payments', [{ amount_cents: 0 }], 'fr')).toThrow(/Paiement : la valeur « montant » n’est pas valide/);
    expect(() => validateRows('price_items', [{ description: 'x', price_cents: -1 }])).toThrow(ValidationError);
  });
});

import { buildDemo } from '../data/seed';
import { MAPPERS, CHILDREN } from './mappers';
import { buildTires } from '../data/seedTires';

describe('the whole sample shop passes validation', () => {
  it('no false alarms on real-looking data', () => {
    const d = buildDemo(); const state = { ...d, tires: buildTires(d.units) } as never;
    const ctx = { companyId: 'c', state };
    const bad: string[] = [];
    for (const mp of MAPPERS) for (const rec of (state as never as Record<string, unknown[]>)[mp.coll] ?? []) { try { validateRows(mp.table, [mp.toRow(rec, ctx)]); } catch (e) { bad.push(String(e)); } }
    for (const ch of CHILDREN) for (const rec of (state as never as Record<string, unknown[]>)[ch.coll] ?? []) { try { validateRows(ch.table, ch.rows(rec as never, ctx) as Array<Record<string, unknown>>); } catch (e) { bad.push(String(e)); } }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});
