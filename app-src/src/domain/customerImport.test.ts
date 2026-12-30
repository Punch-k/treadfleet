import { describe, expect, it } from 'vitest';
import { CUSTOMER_TEMPLATE, planCustomerImport } from './customerImport';
import type { Fleet } from './types';
import type { Unit } from './fleet';

describe('customer + unit import', () => {
  it('reads the template: one fleet, a tractor and a trailer', () => {
    const p = planCustomerImport(CUSTOMER_TEMPLATE, [], []);
    expect(p.errors).toEqual([]);
    expect(p.newFleets).toHaveLength(1);
    expect(p.newFleets[0]).toMatchObject({ name: 'Northline Freight', apEmail: 'ap@northline.example', termsDays: 30, poRequired: true });
    expect(p.newUnits.map(u => [u.number, u.kind, u.config, u.year, u.odometerKm])).toEqual([['T-101', 'tractor', 'tractor_6x4', 2021, 412000], ['TR-55', 'trailer', 'trailer_tandem', 2019, undefined]]);
    expect(p.newUnits.every(u => u.fleetId === p.newFleets[0].id)).toBe(true);
  });
  it('updates existing fleets and units instead of duplicating; French semicolon headers', () => {
    const fleets = [{ id: 'f1', name: 'Transport Boréal', poRequired: false }] as Fleet[];
    const units = [{ id: 'u1', fleetId: 'f1', number: '22', kind: 'tractor', config: 'tractor_6x4', tires: {}, readings: [] }] as unknown as Unit[];
    const p = planCustomerImport('Client;Courriel;Unité;Type;Année\ntransport boréal;compta@boreal.example;22;;2020\nTransport Boréal;;R-9;remorque;\nNouveau;bad-email;;;\n', fleets, units);
    expect(p.newFleets.map(f => f.name)).toEqual(['Nouveau']);
    expect(p.newFleets[0].apEmail).toBeUndefined();
    expect(p.updatedFleets.map(f => [f.id, f.apEmail])).toEqual([['f1', 'compta@boreal.example']]);
    expect(p.updatedUnits.map(u => [u.id, u.year])).toEqual([['u1', 2020]]);
    expect(p.newUnits.map(u => [u.number, u.kind])).toEqual([['R-9', 'trailer']]);
  });
  it('reports missing customer column and duplicate units', () => {
    expect(planCustomerImport('Name,Unit\nA,1', [], []).errors[0]).toMatch(/customer/);
    expect(planCustomerImport('Customer,Unit\nA,1\nA,1', [], []).errors).toEqual(['Row 3: unit 1 listed twice for A']);
  });
});
