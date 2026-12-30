// Data store. Demo mode keeps everything in this browser (localStorage). The hosted app swaps in a Supabase-backed
// store with the same shape (see supabase/migrations).
import { useSyncExternalStore } from 'react';
import type { Company, Fleet, Job, JobLine, Lang, PriceItem, TorqueRecord } from './domain/types';
import type { Bay, Casing, Driver, Dvir, FuelEntry, Geofence, Payment, PmSchedule, PurchaseOrder, Quote, Request, Rule, StockLevel, StockMove, Technician, TimeEntry, Unit, UnitPos, Vendor } from './domain/fleet';
import { DEFAULT_RULES } from './domain/fleet';
import { uid } from './domain/lines';
import { termsDays } from './domain/accounts';
import { buildDemo } from './data/seed';
import { buildTires } from './data/seedTires';
import { applyTireChange, parseDot, type Tire, type TireChange } from './domain/tires';
import { HOSTED } from './backend/supabase';

export type Role = 'owner' | 'tech' | 'fleet';

export interface State {
  v: 2;
  company?: Company;
  fleets: Fleet[]; prices: PriceItem[]; jobs: Job[];
  units: Unit[]; techs: Technician[]; stock: StockLevel[]; moves: StockMove[];
  casings: Casing[]; requests: Request[]; payments: Payment[]; rules: Rule[]; quotes: Quote[];
  geofences: Geofence[]; pm: PmSchedule[]; dvirs: Dvir[]; drivers: Driver[]; fuel: FuelEntry[]; vendors: Vendor[]; pos: PurchaseOrder[]; bays: Bay[]; time: TimeEntry[];
  /** every tracked tire (DOT, position, history) */
  tires: Tire[];
  lang: Lang; role: Role; techId?: string; portalFleetId?: string;
  /** onboarding: steps the owner finished or dismissed */
  onboarding: { dismissed?: boolean; seen: string[] };
  /** assumptions behind the Value page (owner can edit) */
  value: { paperMinPerJob: number; officeRate: number; missedLinePct: number; paperDaysToInvoice: number };
}

const KEY = 'treadfleet-demo-v2';
const empty: State = { v: 2, fleets: [], prices: [], jobs: [], units: [], techs: [], stock: [], moves: [], casings: [], requests: [], payments: [], rules: DEFAULT_RULES, quotes: [], geofences: [], pm: [], dvirs: [], drivers: [], fuel: [], vendors: [], pos: [], bays: [{ id: 'bay1', name: 'Bay 1' }, { id: 'bay2', name: 'Bay 2' }], time: [], tires: [], lang: 'en', role: 'owner', onboarding: { seen: [] }, value: { paperMinPerJob: 20, officeRate: 35, missedLinePct: 4, paperDaysToInvoice: 5 } };

function load(): State {
  // hosted: business data lives on the server only; just the language preference is kept locally
  if (HOSTED) { try { const l = localStorage.getItem('treadfleet-lang'); return { ...empty, lang: l === 'fr' ? 'fr' : 'en' }; } catch { return empty; } }
  try { const s = localStorage.getItem(KEY); if (s) { const p = JSON.parse(s); if (p.v === 2) return { ...empty, ...p, value: { ...empty.value, ...p.value }, onboarding: { ...empty.onboarding, ...p.onboarding } }; } } catch { /* private mode */ }
  return empty;
}

let state: State = load();
const subs = new Set<() => void>();
let saveT: number | undefined;
function emit() {
  window.clearTimeout(saveT);
  saveT = window.setTimeout(() => { try { if (HOSTED) localStorage.setItem('treadfleet-lang', state.lang); else localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota or private mode */ } }, 120);
  subs.forEach(f => f());
}
export function set(fn: (s: State) => State) { state = fn(state); emit(); }
export function get() { return state; }
export function subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
/** Hosted sync only: swap in the server's copy. */
export function replaceState(next: State) { state = next; emit(); }
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb); }, () => sel(state));
}

const now = () => new Date().toISOString();
const who = () => (state.role === 'owner' ? 'Office' : state.role === 'fleet' ? `${state.fleets.find(f => f.id === state.portalFleetId)?.name ?? 'Fleet'} (portal)` : state.techs.find(t => t.id === state.techId)?.name ?? 'Tech');
const log = (j: Job, what: string): Job => ({ ...j, history: [...j.history, { at: now(), who: who(), what }] });
const mapJob = (id: string, f: (j: Job) => Job) => set(s => ({ ...s, jobs: s.jobs.map(j => (j.id === id ? f(j) : j)) }));
const frozen = (j: Job) => ['approved', 'sent', 'closed'].includes(j.status);

export const actions = {
  setLang: (lang: Lang) => set(s => ({ ...s, lang })),
  setRole: (role: Role) => set(s => {
    // default technician: the first one with work assigned today
    const busy = s.techs.find(t => s.jobs.some(j => j.techName === t.name && ['new', 'dispatched', 'recorded'].includes(j.status)));
    return { ...s, role, techId: s.techId ?? busy?.id ?? s.techs[0]?.id, portalFleetId: s.portalFleetId ?? s.fleets[0]?.id };
  }),
  setPortalFleet: (portalFleetId: string) => set(s => ({ ...s, portalFleetId })),
  markSeen: (step: string) => set(s => (s.onboarding.seen.includes(step) ? s : { ...s, onboarding: { ...s.onboarding, seen: [...s.onboarding.seen, step] } })),
  dismissOnboarding: () => set(s => ({ ...s, onboarding: { ...s.onboarding, dismissed: true } })),
  setValue: (v: Partial<State['value']>) => set(s => ({ ...s, value: { ...s.value, ...v } })),
  setTech: (techId: string) => set(s => ({ ...s, techId })),
  saveCompany: (c: Company) => set(s => ({ ...s, company: c })),
  reset: () => { state = { ...empty, lang: state.lang }; emit(); },
  loadDemo: () => set(s => { const d = buildDemo(); return { ...empty, ...d, tires: buildTires(d.units), lang: s.lang, role: s.role, techId: undefined, portalFleetId: undefined }; }),
  /** receive tires into stock (from a PO or a walk-in); returns the new ids. DOT is required and checked. */
  receiveTires: (items: Array<Omit<Tire, 'id' | 'status' | 'events' | 'kmRun'>>): string[] => {
    const ids = items.map(() => uid('tr'));
    const at = now();
    set(s => ({ ...s, tires: [...s.tires, ...items.map((t, i) => {
      const d = parseDot(t.dot); if (!d.valid) throw new Error(`DOT code not valid: ${t.dot}`);
      if (s.tires.some(x => x.dot === d.normalised && x.status !== 'scrapped')) throw new Error(`DOT ${d.normalised} is already in the register`);
      return { ...t, dot: d.normalised, id: ids[i], status: 'in_stock' as const, kmRun: 0, events: [{ at, kind: 'received' as const }] };
    })] }));
    return ids;
  },
  /** a technician's tire change on a job: updates the tire register, the unit's wheel map and the job record together */
  recordTireChange: (jobId: string, ch: TireChange) => set(s => {
    const j = s.jobs.find(x => x.id === jobId); if (!j || frozen(j)) return s;
    const u = s.units.find(x => x.id === j.unitId || (x.number === j.unit && x.fleetId === j.fleetId)); if (!u) throw new Error('this job has no unit');
    const tires = applyTireChange(s.tires, ch, { unitId: u.id, fleetId: u.fleetId, odometerKm: u.odometerKm, at: now(), jobId });
    const on = ch.onTireId ? tires.find(t => t.id === ch.onTireId) : undefined;
    const wheel = { ...u.tires };
    if (on) wheel[ch.posKey] = { size: on.size, brand: on.brand, tread32: on.tread32 ?? 0, installedAt: now() };
    else delete wheel[ch.posKey];
    const label = [ch.offTireId && `off ${s.tires.find(t => t.id === ch.offTireId)?.dot} (${ch.reason})`, on && `on ${on.dot}`].filter(Boolean).join(', ');
    return { ...s, tires, units: s.units.map(x => (x.id === u.id ? { ...x, tires: wheel } : x)),
      jobs: s.jobs.map(x => (x.id === jobId ? log({ ...x, tireChanges: [...(x.tireChanges ?? []), { ...ch, offDot: s.tires.find(t => t.id === ch.offTireId)?.dot, onDot: on?.dot }] }, `tire ${ch.posKey}: ${label}`) : x)) };
  }),

  upsertFleet: (f: Fleet) => set(s => ({ ...s, fleets: s.fleets.some(x => x.id === f.id) ? s.fleets.map(x => (x.id === f.id ? f : x)) : [...s.fleets, f] })),
  deleteFleet: (id: string) => set(s => ({ ...s, fleets: s.fleets.filter(x => x.id !== id) })),
  upsertUnit: (u: Unit) => set(s => ({ ...s, units: s.units.some(x => x.id === u.id) ? s.units.map(x => (x.id === u.id ? u : x)) : [...s.units, u] })),
  upsertPrice: (p: PriceItem) => set(s => ({ ...s, prices: s.prices.some(x => x.id === p.id) ? s.prices.map(x => (x.id === p.id ? p : x)) : [...s.prices, p] })),
  deletePrice: (id: string) => set(s => ({ ...s, prices: s.prices.filter(x => x.id !== id) })),
  addPrices: (items: PriceItem[]) => set(s => ({ ...s, prices: [...s.prices, ...items] })),
  upsertTech: (t: Technician) => set(s => ({ ...s, techs: s.techs.some(x => x.id === t.id) ? s.techs.map(x => (x.id === t.id ? t : x)) : [...s.techs, t] })),
  setRule: (r: Rule) => set(s => ({ ...s, rules: s.rules.map(x => (x.id === r.id ? r : x)) })),

  createJob: (j: Partial<Job>): string => {
    const id = uid('job');
    set(s => {
      const number = Math.max(1000, ...s.jobs.map(x => x.number)) + 1;
      const job: Job = { id, number, type: 'road_call', status: j.techName ? 'dispatched' : 'new', province: s.company?.province ?? 'ON', createdAt: now(), photos: [], lines: [], torque: [], history: [], priority: 'normal', ...j };
      return { ...s, jobs: [log(job, 'created'), ...s.jobs] };
    });
    return id;
  },
  updateJob: (id: string, patch: Partial<Job>, what?: string) => mapJob(id, j => (what ? log({ ...j, ...patch }, what) : { ...j, ...patch })),
  setLines: (id: string, lines: JobLine[]) => mapJob(id, j => (frozen(j) ? j : { ...j, lines })),
  setTorque: (id: string, torque: TorqueRecord[]) => mapJob(id, j => ({ ...j, torque })),
  assign: (id: string, techName: string | undefined, scheduledAt?: string) => mapJob(id, j => log({ ...j, techName, scheduledAt: scheduledAt ?? j.scheduledAt ?? now(), status: techName ? (j.status === 'new' ? 'dispatched' : j.status) : 'new' }, techName ? `dispatched to ${techName}` : 'unassigned')),
  approve: (id: string) => set(s => {
    const j = s.jobs.find(x => x.id === id); if (!s.company || !j || frozen(j)) return s;
    const c = s.company; const invoiceNo = `${c.invoicePrefix}${c.nextInvoiceNo}`;
    return { ...s, company: { ...c, nextInvoiceNo: c.nextInvoiceNo + 1 }, jobs: s.jobs.map(x => (x.id === id ? log({ ...x, status: 'approved', invoiceNo, approvedAt: now() }, `approved ${invoiceNo}`) : x)) };
  }),
  markSent: (id: string) => set(s => {
    const j = s.jobs.find(x => x.id === id); if (!j) return s;
    const due = new Date(Date.now() + termsDays(s.fleets.find(f => f.id === j.fleetId)) * 864e5).toISOString();
    return { ...s, jobs: s.jobs.map(x => (x.id === id ? log({ ...x, status: 'sent', sentAt: now(), dueAt: due }, 'sent to fleet') : x)) };
  }),
  recordPayment: (p: Omit<Payment, 'id'>) => set(s => ({
    ...s, payments: [...s.payments, { ...p, id: uid('pay') }],
    jobs: s.jobs.map(j => (j.id === p.jobId ? log({ ...j, status: 'closed', paidAt: p.at }, 'payment recorded') : j)),
  })),
  convertRequest: (rid: string, jobId: string) => set(s => ({ ...s, requests: s.requests.map(r => (r.id === rid ? { ...r, status: 'converted', jobId } : r)) })),
  dismissRequest: (rid: string) => set(s => ({ ...s, requests: s.requests.map(r => (r.id === rid ? { ...r, status: 'dismissed' } : r)) })),
  setStock: (priceItemId: string, location: string, qty: number) => set(s => ({ ...s, stock: s.stock.map(x => (x.priceItemId === priceItemId && x.location === location ? { ...x, qty: Math.max(0, qty) } : x)) })),
  /** stock count / opening stock import: set on-hand (and min) per item and location, logging each change as a count */
  importStock: (rows: Array<{ priceItemId: string; location: string; qty: number; min?: number }>) => set(s => {
    let stock = [...s.stock]; const moves = [...s.moves];
    for (const r of rows) {
      const i = stock.findIndex(x => x.priceItemId === r.priceItemId && x.location === r.location);
      const was = i >= 0 ? stock[i].qty : 0;
      if (i >= 0) stock[i] = { ...stock[i], qty: r.qty, min: r.min ?? stock[i].min }; else stock = [...stock, { priceItemId: r.priceItemId, location: r.location, qty: r.qty, min: r.min ?? 0 }];
      if (r.qty !== was) moves.push({ id: uid('mv'), at: now(), priceItemId: r.priceItemId, to: r.location, qty: r.qty - was, reason: 'count' });
    }
    return { ...s, stock, moves };
  }),
  transfer: (priceItemId: string, from: string, to: string, qty: number) => set(s => ({
    ...s,
    stock: s.stock.map(x => x.priceItemId !== priceItemId ? x : x.location === from ? { ...x, qty: Math.max(0, x.qty - qty) } : x.location === to ? { ...x, qty: x.qty + qty } : x),
    moves: [...s.moves, { id: uid('mv'), at: now(), priceItemId, from, to, qty, reason: 'transfer' }],
  })),
  setCasing: (cid: string, patch: Partial<Casing>) => set(s => ({ ...s, casings: s.casings.map(c => (c.id === cid ? { ...c, ...patch } : c)) })),
  addCasing: (c: Omit<Casing, 'id'>) => set(s => ({ ...s, casings: [...s.casings, { ...c, id: uid('cs') }] })),
  addRequest: (r: Omit<Request, 'id' | 'receivedAt' | 'status'>) => set(s => ({ ...s, requests: [{ ...r, id: uid('rq'), receivedAt: now(), status: 'new' }, ...s.requests] })),
  deleteTech: (id: string) => set(s => ({ ...s, techs: s.techs.filter(t => t.id !== id) })),
  deleteUnit: (id: string) => set(s => ({ ...s, units: s.units.filter(u => u.id !== id) })),
  /** stock leaves the technician's truck (or the shop) when a job's tire lines are approved */
  consumeStock: (jobId: string) => set(s => {
    const j = s.jobs.find(x => x.id === jobId); if (!j) return s;
    const loc = s.techs.find(t => t.name === j.techName)?.truck ?? 'Shop';
    let stock = s.stock; const moves = [...s.moves];
    for (const l of j.lines) {
      const p = s.prices.find(x => x.id === l.priceItemId); if (!p || p.kind !== 'tire') continue;
      const has = stock.find(x => x.priceItemId === p.id && x.location === loc) ? loc : 'Shop';
      stock = stock.map(x => (x.priceItemId === p.id && x.location === has ? { ...x, qty: Math.max(0, x.qty - l.qty) } : x));
      moves.push({ id: uid('mv'), at: now(), priceItemId: p.id, from: has, qty: l.qty, reason: 'job', jobId });
    }
    return { ...s, stock, moves };
  }),

  // Quotes / estimates: built from the price list, approved by the fleet in its portal, then turned into a job.
  createQuote: (q: Partial<Quote>): string => {
    const id = uid('q');
    set(s => {
      const number = Math.max(500, ...s.quotes.map(x => x.number)) + 1;
      return { ...s, quotes: [{ id, number, title: '', lines: [], status: 'draft', createdAt: now(), province: s.company?.province ?? 'ON', ...q } as Quote, ...s.quotes] };
    });
    return id;
  },
  updateQuote: (id: string, patch: Partial<Quote>) => set(s => ({ ...s, quotes: s.quotes.map(q => (q.id === id ? { ...q, ...patch } : q)) })),
  sendQuote: (id: string) => set(s => ({ ...s, quotes: s.quotes.map(q => (q.id === id ? { ...q, status: 'sent', sentAt: now() } : q)) })),
  decideQuote: (id: string, ok: boolean, note?: string) => set(s => ({ ...s, quotes: s.quotes.map(q => (q.id === id ? { ...q, status: ok ? 'approved' : 'declined', decidedAt: now(), decidedBy: who(), decisionNote: note } : q)) })),
  quoteToJob: (qid: string): string | undefined => {
    const q = state.quotes.find(x => x.id === qid); if (!q) return;
    const jid = actions.createJob({ fleetId: q.fleetId, unit: q.unit, unitId: q.unitId, po: q.po, type: q.type ?? 'shop', description: q.title, lines: q.lines.map(l => ({ ...l, id: uid('ln') })), priority: 'normal' });
    set(s => ({ ...s, quotes: s.quotes.map(x => (x.id === qid ? { ...x, jobId: jid } : x)) }));
    return jid;
  },
  deleteQuote: (id: string) => set(s => ({ ...s, quotes: s.quotes.filter(q => q.id !== id) })),

  // ---- fleet management ----
  moveUnits: (posById: Record<string, UnitPos>) => set(s => ({ ...s, units: s.units.map(u => (posById[u.id] ? { ...u, pos: posById[u.id] } : u)) })),
  upsertGeofence: (g: Geofence) => set(s => ({ ...s, geofences: s.geofences.some(x => x.id === g.id) ? s.geofences.map(x => (x.id === g.id ? g : x)) : [...s.geofences, g] })),
  deleteGeofence: (id: string) => set(s => ({ ...s, geofences: s.geofences.filter(g => g.id !== id) })),
  upsertPm: (p: PmSchedule) => set(s => ({ ...s, pm: s.pm.some(x => x.id === p.id) ? s.pm.map(x => (x.id === p.id ? p : x)) : [...s.pm, p] })),
  deletePm: (id: string) => set(s => ({ ...s, pm: s.pm.filter(p => p.id !== id) })),
  /** mark a PM task done now (resets its counters to the unit's current odometer, hours and date) */
  completePm: (id: string) => set(s => ({ ...s, pm: s.pm.map(p => { if (p.id !== id) return p; const u = s.units.find(x => x.id === p.unitId); return { ...p, lastKm: u?.odometerKm ?? p.lastKm, lastHours: u?.engineHours ?? p.lastHours, lastAt: now() }; }) })),
  /** schedule PM tasks as a shop work order in a bay */
  pmToJob: (pmIds: string[]): string | undefined => {
    const items = state.pm.filter(p => pmIds.includes(p.id)); if (!items.length) return;
    const u = state.units.find(x => x.id === items[0].unitId); if (!u) return;
    const lab = state.prices.find(p => p.kind === 'labour');
    return actions.createJob({ fleetId: u.fleetId, unit: u.number, unitId: u.id, type: 'shop', location: 'Shop', bayId: state.bays[0]?.id, description: `PM: ${items.map(i => i.task).join(', ')}`, lines: lab ? [{ id: uid('ln'), priceItemId: lab.id, description: `${lab.description} · PM`, qty: items.length, unitPriceCents: lab.priceCents, taxable: lab.taxable }] : [] });
  },
  addDvir: (d: Omit<Dvir, 'id' | 'status'>) => set(s => ({ ...s, dvirs: [{ ...d, id: uid('dv'), status: d.items.some(i => !i.ok) ? 'open' : 'no_defects' } as Dvir, ...s.dvirs] })),
  /** failed inspection items become one work order */
  dvirToJob: (dvirId: string): string | undefined => {
    const d = state.dvirs.find(x => x.id === dvirId); if (!d) return;
    const u = state.units.find(x => x.id === d.unitId);
    const bad = d.items.filter(i => !i.ok);
    const jid = actions.createJob({ fleetId: d.fleetId, unit: u?.number, unitId: u?.id, type: 'shop', location: 'Shop', priority: bad.some(b => /tire|lug|brake/i.test(b.item)) ? 'high' : 'normal', dvirId: d.id, description: `Inspection defects: ${bad.map(b => `${b.item}${b.note ? ` (${b.note})` : ''}`).join('; ')}` });
    set(s => ({ ...s, dvirs: s.dvirs.map(x => (x.id === dvirId ? { ...x, status: 'converted', jobId: jid } : x)) }));
    return jid;
  },
  upsertDriver: (d: Driver) => set(s => ({ ...s, drivers: s.drivers.some(x => x.id === d.id) ? s.drivers.map(x => (x.id === d.id ? d : x)) : [...s.drivers, d] })),
  addFuel: (f: Omit<FuelEntry, 'id'>) => set(s => ({ ...s, fuel: [{ ...f, id: uid('fu') }, ...s.fuel] })),
  addFuelBatch: (rows: Array<Omit<FuelEntry, 'id'>>) => set(s => ({ ...s, fuel: [...rows.map(f => ({ ...f, id: uid('fu') })), ...s.fuel] })),
  upsertVendor: (v: Vendor) => set(s => ({ ...s, vendors: s.vendors.some(x => x.id === v.id) ? s.vendors.map(x => (x.id === v.id ? v : x)) : [...s.vendors, v] })),
  /** supplier catalogue import: merge costs into one vendor's price list */
  setVendorCosts: (vendorId: string, costs: Record<string, number>) => set(s => ({ ...s, vendors: s.vendors.map(v => (v.id === vendorId ? { ...v, prices: { ...v.prices, ...costs } } : v)) })),
  /** a hand-made draft PO for one vendor */
  createPo: (vendorId: string, lines: PurchaseOrder['lines']): string => {
    const id = uid('po');
    set(s => ({ ...s, pos: [{ id, number: Math.max(3100, ...s.pos.map(p => p.number)) + 1, vendorId, status: 'draft' as const, createdAt: now(), lines }, ...s.pos] }));
    return id;
  },
  /** one draft PO per vendor for everything below its minimum, using each item's cheapest vendor */
  autoPurchaseOrders: (): number => {
    const low = state.stock.filter(x => x.min > 0 && x.qty < x.min);
    const byVendor = new Map<string, PurchaseOrder['lines']>();
    for (const l of low) {
      const v = [...state.vendors].filter(x => x.prices[l.priceItemId] != null).sort((a, b) => a.prices[l.priceItemId] - b.prices[l.priceItemId])[0]; if (!v) continue;
      const lines = byVendor.get(v.id) ?? []; lines.push({ priceItemId: l.priceItemId, qty: l.min * 2 - l.qty, costCents: v.prices[l.priceItemId], location: l.location }); byVendor.set(v.id, lines);
    }
    set(s => { let num = Math.max(3100, ...s.pos.map(p => p.number)); return { ...s, pos: [...[...byVendor].map(([vendorId, lines]) => ({ id: uid('po'), number: ++num, vendorId, status: 'draft' as const, createdAt: now(), auto: true, lines })), ...s.pos] }; });
    return byVendor.size;
  },
  setPoStatus: (id: string, status: PurchaseOrder['status']) => set(s => {
    const po = s.pos.find(p => p.id === id); if (!po || po.status === 'received') return s;
    let stock = s.stock; const moves = [...s.moves];
    if (status === 'received') for (const l of po.lines) {
      stock = stock.some(x => x.priceItemId === l.priceItemId && x.location === l.location) ? stock.map(x => (x.priceItemId === l.priceItemId && x.location === l.location ? { ...x, qty: x.qty + l.qty } : x)) : [...stock, { priceItemId: l.priceItemId, location: l.location, qty: l.qty, min: 0 }];
      moves.push({ id: uid('mv'), at: now(), priceItemId: l.priceItemId, to: l.location, qty: l.qty, reason: 'received' });
    }
    return { ...s, stock, moves, pos: s.pos.map(p => (p.id === id ? { ...p, status } : p)) };
  }),
  startTimer: (jobId: string, techName: string, task: string) => set(s => ({ ...s, time: [...s.time.map(t => (t.techName === techName && !t.end ? { ...t, end: now() } : t)), { id: uid('te'), jobId, techName, task, start: now() }] })),
  stopTimer: (techName: string) => set(s => ({ ...s, time: s.time.map(t => (t.techName === techName && !t.end ? { ...t, end: now() } : t)) })),
  /** a scanned barcode: match a price-list code or tire size and allocate it to the job (stock comes off when the invoice is sent) */
  scanPart: (jobId: string, code: string): boolean => {
    const c = code.trim(); const p = state.prices.find(x => x.code.toLowerCase() === c.toLowerCase()) ?? state.prices.find(x => x.kind === 'tire' && !!x.size && c.toUpperCase().includes(x.size.toUpperCase()));
    mapJob(jobId, j => log({ ...j, scannedParts: [...(j.scannedParts ?? []), { code: c, priceItemId: p?.id, at: now() }], lines: p && !frozen(j) ? [...j.lines, { id: uid('ln'), priceItemId: p.id, description: p.description, qty: 1, unitPriceCents: p.kind === 'credit' ? -p.priceCents : p.priceCents, taxable: p.taxable, evidence: `scanned ${c}` }] : j.lines }, p ? `scanned part ${p.code}` : `scanned unknown code ${c}`));
    return !!p;
  },
};

// Approving an invoice also takes its tires out of stock (the technician's truck first, then the shop).
const approveOnly = actions.approve;
actions.approve = (id: string) => {
  const before = state.jobs.find(j => j.id === id)?.status;
  approveOnly(id);
  if (before !== 'approved' && state.jobs.find(j => j.id === id)?.status === 'approved') actions.consumeStock(id);
};
