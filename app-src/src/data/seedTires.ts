// Demo tire register built from the demo units: one tracked tire per mounted position, shop stock, and
// two years of removed/scrapped tires so the reports have real history. Deterministic; all DOT codes are made up.
import type { Unit } from '../domain/fleet';
import type { RemovalReason, Tire } from '../domain/tires';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1103515245 + 12345) >>> 0; return s / 2 ** 32; }; }
const DAY = 864e5;
const PLANTS: Record<string, string[]> = { Michelin: ['B6', 'M3', 'FF'], Bridgestone: ['W2', 'YN'], Goodyear: ['PJ', 'MD'], Continental: ['A3', 'HB'], Retread: ['RT', 'BD'], Budget: ['UX', '3K'] };
const COST: Record<string, number> = { Michelin: 68000, Bridgestone: 64000, Goodyear: 62000, Continental: 59000, Retread: 26000, Budget: 38000 };
const LIFE_KM: Record<string, number> = { Michelin: 210000, Bridgestone: 195000, Goodyear: 185000, Continental: 175000, Retread: 120000, Budget: 110000 };

export function buildTires(units: Unit[], now = Date.now()): Tire[] {
  const r = rng(20261225);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  let n = 0;
  const dot = (brand: string, madeAt: number) => {
    const d = new Date(madeAt); const wk = Math.min(52, Math.max(1, Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY + 1) / 7)));
    return `DOT ${pick(PLANTS[brand] ?? ['XX'])}${pick(['1X', '2V', '7H', 'K9'])}${pick(['ABC', 'HRT', 'L0P', '9TR'])}${String(wk).padStart(2, '0')}${String(d.getUTCFullYear() % 100).padStart(2, '0')}`;
  };
  const out: Tire[] = [];
  for (const u of units) {
    for (const [pos, st] of Object.entries(u.tires)) {
      if (!st) continue;
      const brand = st.brand ?? 'Michelin';
      const installed = Date.parse(st.installedAt);
      const age = int(1, pos.startsWith('steer') ? 15 : 20) * 0.5;       // 0.5-8.5 y steer, up to 11 y other: a few exceed fleet age limits
      const runKm = int(15000, 140000);
      out.push({
        id: `tr_${(++n).toString(36)}`, dot: dot(brand, installed - age * 365 * DAY), brand, model: brand === 'Retread' ? 'Bandag BDR' : pick(['XDA', 'R283', 'G661', 'HDR2']),
        size: st.size, loadRange: 'G', kind: brand === 'Retread' ? 'retread' : 'new', retreads: brand === 'Retread' ? int(1, 2) : 0,
        costCents: COST[brand] ?? 50000, status: 'mounted', fleetId: u.fleetId, unitId: u.id, posKey: pos,
        mountedKm: Math.max(0, (u.odometerKm ?? 300000) - runKm), kmRun: 0, tread32: st.tread32,
        events: [{ at: new Date(installed).toISOString(), kind: 'mounted', unitId: u.id, posKey: pos, km: Math.max(0, (u.odometerKm ?? 300000) - runKm) }],
      });
    }
  }
  // shop and truck stock
  for (let i = 0; i < 18; i++) {
    const brand = pick(['Michelin', 'Bridgestone', 'Goodyear', 'Retread', 'Budget']);
    out.push({ id: `tr_${(++n).toString(36)}`, dot: dot(brand, now - int(30, 400) * DAY), brand, size: pick(['11R22.5', '11R22.5', '295/75R22.5', '11R24.5']), loadRange: 'G',
      kind: brand === 'Retread' ? 'retread' : 'new', retreads: brand === 'Retread' ? 1 : 0, costCents: COST[brand], status: 'in_stock', kmRun: 0, tread32: brand === 'Retread' ? 26 : 22,
      events: [{ at: new Date(now - int(5, 60) * DAY).toISOString(), kind: 'received' }] });
  }
  // two years of history: tires that came off, with why
  const reasons: Array<[RemovalReason, number]> = [['worn_out', 40], ['irregular_wear', 14], ['run_flat', 12], ['road_hazard', 10], ['puncture_unrepairable', 8], ['sidewall_damage', 6], ['separation', 4], ['aged_out', 3], ['bead_damage', 3]];
  const total = reasons.reduce((a, [, w]) => a + w, 0);
  for (let i = 0; i < 70 && units.length; i++) {
    const u = pick(units); const pos = pick(Object.keys(u.tires)); const brand = pick(['Michelin', 'Bridgestone', 'Goodyear', 'Continental', 'Retread', 'Budget']);
    let x = r() * total; const reason = reasons.find(([, w]) => (x -= w) < 0)![0];
    const off = now - int(10, 720) * DAY; const life = LIFE_KM[brand] * (reason === 'worn_out' ? 0.85 + r() * 0.3 : 0.15 + r() * 0.5);
    const scrapped = !['worn_out', 'irregular_wear'].includes(reason);
    out.push({ id: `tr_${(++n).toString(36)}`, dot: dot(brand, off - int(400, 1500) * DAY), brand, size: u.tires[pos]?.size ?? '11R22.5', loadRange: 'G',
      kind: brand === 'Retread' ? 'retread' : 'new', retreads: brand === 'Retread' ? 1 : 0, costCents: COST[brand], status: scrapped ? 'scrapped' : 'removed', fleetId: u.fleetId,
      kmRun: Math.round(life), tread32: reason === 'worn_out' ? int(3, 5) : int(6, 14),
      events: [{ at: new Date(off - life / 600 * DAY).toISOString(), kind: 'mounted', unitId: u.id, posKey: pos }, { at: new Date(off).toISOString(), kind: scrapped ? 'scrapped' : 'removed', unitId: u.id, posKey: pos, reason }] });
  }
  return out;
}
