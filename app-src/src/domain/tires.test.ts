import { describe, expect, it } from 'vitest';
import { applyTireChange, costByBrand, costPer1000Km, parseDot, recallMatches, removalPareto, tireAgeYears, tireAlerts, treadStatus, type Tire } from './tires';

const now = new Date(Date.UTC(2026, 11, 25));
const tire = (p: Partial<Tire>): Tire => ({ id: 't', dot: 'DOT 4B1X ABC 2321', brand: 'Michelin', size: '11R22.5', kind: 'new', retreads: 0, costCents: 60000, status: 'in_stock', kmRun: 0, events: [], ...p });

describe('DOT codes', () => {
  it('reads the week and year from the last four digits', () => {
    const d = parseDot('dot 4b1x abc 2321', now);
    expect(d).toMatchObject({ valid: true, normalised: 'DOT 4B1XABC2321', week: 23, year: 2021 });
  });
  it('rejects bad dates and impossible weeks', () => {
    expect(parseDot('DOT 4B1X ABC 5921', now).error).toBe('week');
    expect(parseDot('DOT 4B1X ABC 23X1', now).error).toBe('date');
    expect(parseDot('DOT 4B1X ABC 0145', now).error).toBe('future');
    expect(parseDot('DOT 12', now).error).toBe('length');
  });
  it('computes tire age', () => {
    expect(tireAgeYears('DOT 4B1XABC0119', now)!).toBeGreaterThan(7.9);
  });
});

describe('tread limits', () => {
  it('flags illegal steer tread at 3/32 but not a drive tire', () => {
    expect(treadStatus(3, 'steer1-L')).toBe('illegal');
    expect(treadStatus(3, 'drive1-L-out')).toBe('pull');
    expect(treadStatus(12, 'drive1-L-out')).toBe('ok');
  });
});

describe('tire change', () => {
  const ctx = { unitId: 'u1', fleetId: 'f1', odometerKm: 250000, at: '2026-12-25T10:00:00Z', jobId: 'j1' };
  const mounted = tire({ id: 'old', status: 'mounted', unitId: 'u1', posKey: 'steer1-L', mountedKm: 150000, kmRun: 0 });
  const spare = tire({ id: 'new', dot: 'DOT 4B1X ABC 4025', brand: 'Bridgestone' });

  it('moves the old tire off with its km and the new one on', () => {
    const out = applyTireChange([mounted, spare], { posKey: 'steer1-L', offTireId: 'old', reason: 'worn_out', offTread32: 4, onTireId: 'new', onTread32: 20 }, ctx);
    const o = out.find(t => t.id === 'old')!, n = out.find(t => t.id === 'new')!;
    expect(o).toMatchObject({ status: 'removed', kmRun: 100000, unitId: undefined, tread32: 4 });
    expect(o.events[o.events.length - 1]).toMatchObject({ kind: 'removed', reason: 'worn_out', jobId: 'j1' });
    expect(n).toMatchObject({ status: 'mounted', unitId: 'u1', posKey: 'steer1-L', mountedKm: 250000 });
  });
  it('scraps a tire that cannot be retreaded', () => {
    const out = applyTireChange([mounted], { posKey: 'steer1-L', offTireId: 'old', reason: 'sidewall_damage' }, ctx);
    expect(out[0].status).toBe('scrapped');
  });
  it('refuses impossible records', () => {
    expect(() => applyTireChange([mounted, spare], { posKey: 'steer1-L', offTireId: 'old' }, ctx)).toThrow(/why/);
    expect(() => applyTireChange([mounted, spare], { posKey: 'steer1-R', offTireId: 'old', reason: 'worn_out' }, ctx)).toThrow(/not on/);
    expect(() => applyTireChange([mounted, tire({ id: 'x', status: 'mounted', unitId: 'u2', posKey: 'steer1-L' })], { posKey: 'steer1-L', onTireId: 'x' }, ctx)).toThrow(/already mounted/);
  });
});

describe('fleet reports', () => {
  const a = tire({ id: 'a', brand: 'Michelin', costCents: 70000, kmRun: 200000 });
  const b = tire({ id: 'b', brand: 'Budget', costCents: 35000, kmRun: 70000 });
  const c = tire({ id: 'c', brand: 'Budget', costCents: 35000, status: 'mounted', unitId: 'u1', mountedKm: 100000, kmRun: 0 });
  it('cost per 1,000 km, live mileage included', () => {
    expect(costPer1000Km(a)).toBe(350);
    expect(costPer1000Km(c, 150000)).toBe(700);
    expect(costPer1000Km(c, 100500)).toBeUndefined();
  });
  it('ranks brands by cost per 1,000 km over finished lives only', () => {
    const r = costByBrand([{ ...a, status: 'scrapped' }, { ...b, status: 'removed' }, c], u => (u === 'u1' ? 150000 : undefined));
    expect(r[0].brand).toBe('Michelin');
    expect(r[1]).toMatchObject({ brand: 'Budget', tires: 1, km: 70000 });   // the mounted Budget tire is not counted
  });
  it('counts removal reasons and finds recalls and alerts', () => {
    const t1 = tire({ id: '1', events: [{ at: '2026-01-01', kind: 'removed', reason: 'run_flat' }, { at: '2026-03-01', kind: 'scrapped', reason: 'run_flat' }] });
    const t2 = tire({ id: '2', events: [{ at: '2026-02-01', kind: 'removed', reason: 'worn_out' }] });
    expect(removalPareto([t1, t2])[0]).toEqual({ reason: 'run_flat', count: 2 });
    expect(recallMatches([tire({ dot: 'DOT 4B1XABC2321' }), tire({ dot: 'DOT 4B1XABC3022' })], '4B', '2021', '5221')).toHaveLength(1);
    const al = tireAlerts([tire({ status: 'mounted', posKey: 'steer1-L', tread32: 3, dot: 'DOT 4B1XABC0115' })], { now });
    expect(al.map(x => x.kind)).toEqual(['illegal', 'aged']);
  });
});
