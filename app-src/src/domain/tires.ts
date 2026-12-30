// Tire-level tracking: every tire is an asset with a DOT code, a position history and a cost per km.
// This is what fleets buy commercial-tire software for (recalls, age limits, why tires come off, which brand is cheapest per km).

/** Removal reasons a technician picks when a tire comes off. Grouped the way fleets report them. */
export const REMOVAL_REASONS = {
  worn_out: { en: 'Worn out (reached pull point)', fr: 'Usé (point de retrait atteint)', group: 'wear', retreadable: true },
  irregular_wear: { en: 'Irregular wear', fr: 'Usure irrégulière', group: 'wear', retreadable: true },
  puncture_repairable: { en: 'Puncture, repairable', fr: 'Crevaison réparable', group: 'damage', retreadable: true },
  puncture_unrepairable: { en: 'Puncture, not repairable', fr: 'Crevaison non réparable', group: 'damage', retreadable: false },
  road_hazard: { en: 'Road hazard / cut', fr: 'Danger routier / coupure', group: 'damage', retreadable: false },
  sidewall_damage: { en: 'Sidewall damage', fr: 'Flanc endommagé', group: 'damage', retreadable: false },
  run_flat: { en: 'Run flat / underinflation', fr: 'Roulé à plat / sous-gonflage', group: 'maintenance', retreadable: false },
  separation: { en: 'Tread or belt separation', fr: 'Séparation bande ou ceinture', group: 'failure', retreadable: false },
  bead_damage: { en: 'Bead damage', fr: 'Talon endommagé', group: 'failure', retreadable: false },
  aged_out: { en: 'Aged out (fleet age limit)', fr: 'Trop vieux (limite de la flotte)', group: 'policy', retreadable: false },
  rotation: { en: 'Rotated / moved position', fr: 'Permutation', group: 'service', retreadable: true },
  customer_request: { en: 'Customer request', fr: 'Demande du client', group: 'service', retreadable: true },
} as const;
export type RemovalReason = keyof typeof REMOVAL_REASONS;

export type TireStatus = 'in_stock' | 'mounted' | 'removed' | 'at_retreader' | 'scrapped';
export interface TireEvent { at: string; kind: 'received' | 'mounted' | 'removed' | 'retreaded' | 'scrapped' | 'inspected'; unitId?: string; posKey?: string; km?: number; tread32?: number; reason?: RemovalReason; jobId?: string }
export interface Tire {
  id: string;
  dot: string;                  // normalised DOT TIN, e.g. "DOT 4B1X ABC 2321"
  brand: string; model?: string; size: string; loadRange?: string;
  kind: 'new' | 'retread'; retreads: number;
  costCents: number;            // purchase or retread cost of the current life
  status: TireStatus;
  fleetId?: string; unitId?: string; posKey?: string;
  mountedKm?: number;           // unit odometer when mounted (current life)
  kmRun: number;                // km run in earlier positions of the current life
  tread32?: number;
  events: TireEvent[];
}

// ---------- DOT TIN ----------
// Since 2000 the date code is the last 4 digits: week (01-53) then 2-digit year. Plant code: 2 or 3 characters
// (3 for plants coded after 2015). A full TIN is 10-13 characters after "DOT".
export interface DotInfo { valid: boolean; normalised: string; plant?: string; week?: number; year?: number; madeOn?: Date; error?: string }
export function parseDot(raw: string, now = new Date()): DotInfo {
  const compact = raw.toUpperCase().replace(/^\s*DOT/, '').replace(/[^A-Z0-9]/g, '');
  const normalised = compact ? `DOT ${compact}` : '';
  if (compact.length < 7 || compact.length > 13) return { valid: false, normalised, error: 'length' };
  const date = compact.slice(-4);
  if (!/^\d{4}$/.test(date)) return { valid: false, normalised, error: 'date' };
  const week = Number(date.slice(0, 2)), yy = Number(date.slice(2));
  if (week < 1 || week > 53) return { valid: false, normalised, error: 'week' };
  const nowYY = now.getUTCFullYear() % 100;
  const year = 2000 + yy;
  if (yy > nowYY + 1) return { valid: false, normalised, error: 'future' };
  const madeOn = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
  return { valid: true, normalised, plant: compact.slice(0, /^[A-Z0-9]{3}/.test(compact) && compact.length >= 12 ? 3 : 2), week, year, madeOn };
}
export function tireAgeYears(dot: string, now = new Date()): number | undefined {
  const d = parseDot(dot, now);
  return d.madeOn ? (now.getTime() - d.madeOn.getTime()) / (365.25 * 864e5) : undefined;
}

// ---------- legal and policy limits ----------
/** Commonly enforced minimum tread for commercial vehicles (steer 4/32", other positions 2/32"). Fleets can set stricter pull points. */
export const LEGAL_MIN_32 = { steer: 4, other: 2 };
export const isSteer = (posKey?: string) => !!posKey && posKey.startsWith('steer');
export function treadStatus(tread32: number | undefined, posKey: string | undefined, pullPoint32 = { steer: 6, other: 4 }): 'unknown' | 'illegal' | 'pull' | 'ok' {
  if (tread32 == null) return 'unknown';
  const steer = isSteer(posKey);
  if (tread32 < (steer ? LEGAL_MIN_32.steer : LEGAL_MIN_32.other)) return 'illegal';
  if (tread32 <= (steer ? pullPoint32.steer : pullPoint32.other)) return 'pull';
  return 'ok';
}

// ---------- cost per km ----------
export function kmOnTire(t: Tire, unitOdometerKm?: number): number {
  const live = t.status === 'mounted' && t.mountedKm != null && unitOdometerKm != null ? Math.max(0, unitOdometerKm - t.mountedKm) : 0;
  return t.kmRun + live;
}
/** Cents per 1,000 km for the current life; undefined until the tire has run 1,000 km. */
export function costPer1000Km(t: Tire, unitOdometerKm?: number): number | undefined {
  const k = kmOnTire(t, unitOdometerKm);
  return k >= 1000 ? Math.round((t.costCents / k) * 1000) : undefined;
}

// ---------- the tire change a technician records on a job ----------
export interface TireChange { posKey: string; offTireId?: string; offDot?: string; reason?: RemovalReason; offTread32?: number; onTireId?: string; onDot?: string; onTread32?: number }

/**
 * Apply one change at a unit position: the old tire comes off (km added, status by reason), the new one goes on.
 * Pure: returns the new tire list. Throws on impossible input so a bad record never reaches the database.
 */
export function applyTireChange(tires: Tire[], ch: TireChange, ctx: { unitId: string; fleetId?: string; odometerKm?: number; at: string; jobId?: string }): Tire[] {
  if (!ch.offTireId && !ch.onTireId) throw new Error('nothing to change');
  if (ch.offTireId && !ch.reason) throw new Error('pick why the tire came off');
  if (ch.onTireId && ch.onTireId === ch.offTireId) throw new Error('the same tire cannot come off and go on');
  const on = ch.onTireId ? tires.find(t => t.id === ch.onTireId) : undefined;
  if (ch.onTireId && !on) throw new Error('tire to mount not found');
  if (on && on.status === 'mounted') throw new Error(`tire ${on.dot} is already mounted on another position`);
  if (on && on.status === 'scrapped') throw new Error(`tire ${on.dot} is scrapped`);
  return tires.map(t => {
    if (ch.offTireId && t.id === ch.offTireId) {
      if (t.status !== 'mounted' || t.unitId !== ctx.unitId || t.posKey !== ch.posKey) throw new Error(`tire ${t.dot} is not on ${ch.posKey} of this unit`);
      const ran = t.mountedKm != null && ctx.odometerKm != null ? Math.max(0, ctx.odometerKm - t.mountedKm) : 0;
      const keep = ch.reason === 'rotation' || ch.reason === 'customer_request' || (ch.reason === 'puncture_repairable');
      const status: TireStatus = keep ? 'in_stock' : REMOVAL_REASONS[ch.reason!].retreadable ? 'removed' : 'scrapped';
      return { ...t, status, unitId: undefined, posKey: undefined, mountedKm: undefined, kmRun: t.kmRun + ran, tread32: ch.offTread32 ?? t.tread32,
        events: [...t.events, { at: ctx.at, kind: status === 'scrapped' ? 'scrapped' : 'removed', unitId: ctx.unitId, posKey: ch.posKey, km: ctx.odometerKm, tread32: ch.offTread32, reason: ch.reason, jobId: ctx.jobId }] };
    }
    if (on && t.id === on.id) {
      return { ...t, status: 'mounted', unitId: ctx.unitId, fleetId: ctx.fleetId ?? t.fleetId, posKey: ch.posKey, mountedKm: ctx.odometerKm, tread32: ch.onTread32 ?? t.tread32,
        events: [...t.events, { at: ctx.at, kind: 'mounted', unitId: ctx.unitId, posKey: ch.posKey, km: ctx.odometerKm, tread32: ch.onTread32, jobId: ctx.jobId }] };
    }
    return t;
  });
}

// ---------- fleet reports ----------
export interface BrandCost { brand: string; tires: number; km: number; per1000: number }
/** Cost per 1,000 km by brand over FINISHED tire lives (removed or scrapped): the number fleets choose brands by.
 *  Tires still on the road are left out; a part-worn tire would look falsely expensive. */
export function costByBrand(tires: Tire[], odo: (unitId?: string) => number | undefined): BrandCost[] {
  const m = new Map<string, { n: number; km: number; cents: number }>();
  for (const t of tires) {
    if (t.status !== 'removed' && t.status !== 'scrapped' && t.status !== 'at_retreader') continue;
    const k = kmOnTire(t, odo(t.unitId));
    if (k < 1000) continue;
    const r = m.get(t.brand) ?? { n: 0, km: 0, cents: 0 };
    r.n++; r.km += k; r.cents += t.costCents; m.set(t.brand, r);
  }
  return [...m].map(([brand, r]) => ({ brand, tires: r.n, km: r.km, per1000: Math.round((r.cents / r.km) * 1000) })).sort((a, b) => a.per1000 - b.per1000);
}
/** Why tires came off, most common first. */
export function removalPareto(tires: Tire[], sinceIso?: string): Array<{ reason: RemovalReason; count: number }> {
  const c = new Map<RemovalReason, number>();
  for (const t of tires) for (const e of t.events) if ((e.kind === 'removed' || e.kind === 'scrapped') && e.reason && (!sinceIso || e.at >= sinceIso)) c.set(e.reason, (c.get(e.reason) ?? 0) + 1);
  return [...c].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}
/** Mounted tires that need action: illegal tread, at pull point, or older than the fleet's age limit. */
export function tireAlerts(tires: Tire[], opts: { maxAgeYears?: { steer: number; other: number }; now?: Date } = {}) {
  const max = opts.maxAgeYears ?? { steer: 7, other: 10 };
  const out: Array<{ tire: Tire; kind: 'illegal' | 'pull' | 'aged'; detail: string }> = [];
  for (const t of tires) {
    if (t.status !== 'mounted') continue;
    const s = treadStatus(t.tread32, t.posKey);
    if (s === 'illegal' || s === 'pull') out.push({ tire: t, kind: s, detail: `${t.tread32}/32"` });
    const age = tireAgeYears(t.dot, opts.now);
    if (age != null && age > (isSteer(t.posKey) ? max.steer : max.other)) out.push({ tire: t, kind: 'aged', detail: `${age.toFixed(1)} y` });
  }
  const rank = { illegal: 0, pull: 1, aged: 2 } as const;
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
}
/** Recall lookup: tires whose DOT matches a plant code and a date-code window (inclusive). */
export function recallMatches(tires: Tire[], plant: string, fromWWYY: string, toWWYY: string) {
  const key = (wwyy: string) => Number(wwyy.slice(2)) * 100 + Number(wwyy.slice(0, 2));
  const lo = key(fromWWYY), hi = key(toWWYY), P = plant.toUpperCase();
  return tires.filter(t => { const d = parseDot(t.dot); if (!d.valid || d.plant !== P) return false; const k = (d.year! % 100) * 100 + d.week!; return k >= lo && k <= hi; });
}
