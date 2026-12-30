/* eslint-disable @typescript-eslint/no-explicit-any -- generic record<->row mapping across 25 collections; rows are validated by the database */
// Maps the app's records to database rows and back. One entry per synced collection.
// Rules: ids are UUIDs; company_id is always set from the signed-in company, never from the client record;
// fields the server controls (invoice numbers, approval) are never written directly.
import type { Company, Fleet, Job, JobLine, PriceItem, TorqueRecord } from '../domain/types';
import type { Bay, Casing, Driver, Dvir, FuelEntry, Geofence, Payment, PmSchedule, PurchaseOrder, Quote, Request, Rule, StockLevel, Technician, TimeEntry, Unit, Vendor } from '../domain/fleet';
import type { State } from '../store';
import type { Tire } from '../domain/tires';

export type Row = Record<string, unknown>;
export interface Ctx { companyId: string; state: State }
const n = <T,>(v: T | undefined | null) => (v === undefined ? null : v);
const FROZEN = ['approved', 'sent', 'closed'];

export const companyToRow = (c: Company): Row => ({
  name: c.name, province: c.province, gst_number: n(c.gstNumber), qst_number: n(c.qstNumber), address: n(c.address), phone: n(c.phone),
  email: n(c.email), invoice_prefix: c.invoicePrefix, default_lang: c.defaultLang, retorque_km: c.retorqueKm ?? 80,
  tech_sends_invoice: c.techSendsInvoice ?? true,
});
export const companyFromRow = (r: Row): Company => ({
  id: r.id as string, name: r.name as string, province: r.province as Company['province'], gstNumber: (r.gst_number as string) ?? undefined, qstNumber: (r.qst_number as string) ?? undefined,
  address: (r.address as string) ?? undefined, phone: (r.phone as string) ?? undefined, email: (r.email as string) ?? undefined, invoicePrefix: r.invoice_prefix as string,
  nextInvoiceNo: r.next_invoice_no as number, stripeConnected: !!r.stripe_account_id, stripeChargesEnabled: !!r.stripe_charges_enabled, defaultLang: r.default_lang as Company['defaultLang'], retorqueKm: r.retorque_km as number, techSendsInvoice: r.tech_sends_invoice as boolean,
});

/** A top-level collection that maps one record to one row. */
export interface Mapper<T> {
  coll: keyof State; table: string; key: (t: T) => string; conflict?: string;
  toRow: (t: T, ctx: Ctx) => Row; fromRow: (r: Row, ctx: Ctx) => T;
  /** append-only tables: new records are inserted, existing ones never updated or deleted from the client */
  appendOnly?: boolean;
}

const techUser = (name: string | undefined, s: State) => (name ? (s.techs as Array<Technician & { userId?: string }>).find(t => t.name === name)?.userId ?? null : null);

export const MAPPERS: Array<Mapper<any>> = [
  { coll: 'fleets', table: 'fleets', key: (f: Fleet) => f.id,
    toRow: (f: Fleet) => ({ id: f.id, name: f.name, ap_email: n(f.apEmail), po_required: f.poRequired, po_pattern: n(f.poPattern), notes: n(f.notes), phone: n(f.phone), contact: n(f.contact), terms_days: f.termsDays ?? 30, contract_prices: f.contractPrices ?? {}, billing: f.billing ?? 'per_job' }),
    fromRow: (r): Fleet => ({ id: r.id as string, name: r.name as string, apEmail: (r.ap_email as string) ?? undefined, poRequired: r.po_required as boolean, poPattern: (r.po_pattern as string) ?? undefined, notes: (r.notes as string) ?? undefined, termsDays: (r.terms_days as number) ?? undefined, contractPrices: (r.contract_prices as Record<string, number>) ?? undefined, billing: (r.billing as Fleet['billing']) ?? 'per_job', phone: (r.phone as string) ?? undefined, contact: (r.contact as string) ?? undefined }) },
  { coll: 'prices', table: 'price_items', key: (p: PriceItem) => p.id,
    toRow: (p: PriceItem) => ({ id: p.id, kind: p.kind, code: p.code, description: p.description, size: n(p.size), unit: p.unit, price_cents: p.priceCents, aliases: p.aliases, taxable: p.taxable }),
    fromRow: (r): PriceItem => ({ id: r.id as string, kind: r.kind as PriceItem['kind'], code: r.code as string, description: r.description as string, size: (r.size as string) ?? undefined, unit: r.unit as PriceItem['unit'], priceCents: r.price_cents as number, aliases: (r.aliases as string[]) ?? [], taxable: r.taxable as boolean }) },
  { coll: 'techs', table: 'technicians', key: (t: Technician) => t.id,
    toRow: (t: Technician & { userId?: string }) => ({ id: t.id, user_id: n(t.userId), name: t.name, phone: t.phone, truck: t.truck, color: t.color, skills: t.skills, shift_start: t.shiftStart, shift_end: t.shiftEnd, status: t.status, lat: t.lat, lng: t.lng }),
    fromRow: (r) => ({ id: r.id as string, userId: (r.user_id as string) ?? undefined, name: r.name as string, phone: (r.phone as string) ?? '', truck: (r.truck as string) ?? '', color: (r.color as string) ?? '#2457c5', skills: (r.skills as Technician['skills']) ?? [], shiftStart: String(r.shift_start ?? '07:00').slice(0, 5), shiftEnd: String(r.shift_end ?? '17:00').slice(0, 5), status: (r.status as Technician['status']) ?? 'available', lat: (r.lat as number) ?? 43.6, lng: (r.lng as number) ?? -79.6 }) },
  { coll: 'units', table: 'units', key: (u: Unit) => u.id,
    toRow: (u: Unit) => ({ id: u.id, fleet_id: u.fleetId, number: u.number, kind: u.kind, config: u.config, make: n(u.make), year: n(u.year), plate: n(u.plate), odometer_km: n(u.odometerKm), mount: n(u.mount), tires: u.tires, pos: n(u.pos), readings: u.readings ?? [], vin: n(u.vin), reg_expires: n(u.regExpires), acquired_at: n(u.acquiredAt), purchase_cents: n(u.purchaseCents), warranty_until: n(u.warrantyUntil), dispose_at: n(u.disposeAt), engine_hours: n(u.engineHours), driver_id: n(u.driverId), docs: (u.docs ?? []).map(d => ({ id: d.id, name: d.name, kind: d.kind, addedAt: d.addedAt })) }),
    fromRow: (r): Unit => ({ id: r.id as string, fleetId: r.fleet_id as string, number: r.number as string, kind: r.kind as Unit['kind'], config: r.config as Unit['config'], make: (r.make as string) ?? undefined, year: (r.year as number) ?? undefined, plate: (r.plate as string) ?? undefined, odometerKm: (r.odometer_km as number) ?? undefined, mount: (r.mount as Unit['mount']) ?? undefined, tires: (r.tires as Unit['tires']) ?? {}, pos: (r.pos as Unit['pos']) ?? undefined, readings: (r.readings as Unit['readings']) ?? [], vin: (r.vin as string) ?? undefined, regExpires: (r.reg_expires as string) ?? undefined, acquiredAt: (r.acquired_at as string) ?? undefined, purchaseCents: (r.purchase_cents as number) ?? undefined, warrantyUntil: (r.warranty_until as string) ?? undefined, disposeAt: (r.dispose_at as string) ?? undefined, engineHours: (r.engine_hours as number) ?? undefined, driverId: (r.driver_id as string) ?? undefined, docs: (r.docs as Unit['docs']) ?? [] }) },
  { coll: 'jobs', table: 'jobs', key: (j: Job) => j.id,
    toRow: (j: Job, ctx) => {
      const row: Row = { id: j.id, number: j.number, fleet_id: n(j.fleetId), unit: n(j.unit), po: n(j.po), location: n(j.location), description: n(j.description), type: j.type,
        tech_name: n(j.techName), tech_user_id: techUser(j.techName, ctx.state), province: j.province, transcript: n(j.transcript), extracted: n(j.extracted),
        unit_id: n(j.unitId), priority: j.priority ?? 'normal', scheduled_at: n(j.scheduledAt), duration_min: n(j.durationMin), started_at: n(j.startedAt), completed_at: n(j.completedAt),
        lat: n(j.lat), lng: n(j.lng), request_id: n(j.requestId), signature: n(j.signature), checklist: n(j.checklist), readings: n(j.readings), history: j.history ?? [], tire_changes: j.tireChanges ?? [], created_at: j.createdAt };
      if (!FROZEN.includes(j.status)) row.status = j.status;   // approval and sending go through server functions only
      if (j.paidAt) row.paid_at = j.paidAt;
      return row;
    },
    fromRow: (r): Job => ({ id: r.id as string, number: r.number as number, fleetId: (r.fleet_id as string) ?? undefined, unit: (r.unit as string) ?? undefined, po: (r.po as string) ?? undefined, location: (r.location as string) ?? undefined, description: (r.description as string) ?? undefined, type: r.type as Job['type'], status: r.status as Job['status'], techName: (r.tech_name as string) ?? undefined, province: r.province as Job['province'], createdAt: r.created_at as string, transcript: (r.transcript as string) ?? undefined, extracted: (r.extracted as Job['extracted']) ?? undefined, photos: [], lines: [], torque: [], invoiceNo: (r.invoice_no as string) ?? undefined, approvedAt: (r.approved_at as string) ?? undefined, sentAt: (r.sent_at as string) ?? undefined, paidAt: (r.paid_at as string) ?? undefined, dueAt: (r.due_at as string) ?? undefined, history: (r.history as Job['history']) ?? [], tireChanges: (r.tire_changes as Job['tireChanges']) ?? [], payUrl: (r.pay_url as string) ?? undefined, unitId: (r.unit_id as string) ?? undefined, priority: (r.priority as Job['priority']) ?? 'normal', scheduledAt: (r.scheduled_at as string) ?? undefined, durationMin: (r.duration_min as number) ?? undefined, startedAt: (r.started_at as string) ?? undefined, completedAt: (r.completed_at as string) ?? undefined, lat: (r.lat as number) ?? undefined, lng: (r.lng as number) ?? undefined, requestId: (r.request_id as string) ?? undefined, signature: (r.signature as Job['signature']) ?? undefined, checklist: (r.checklist as Job['checklist']) ?? undefined, readings: (r.readings as Job['readings']) ?? undefined }) },
  { coll: 'quotes', table: 'quotes', key: (q: Quote) => q.id,
    toRow: (q: Quote) => ({ id: q.id, number: q.number, fleet_id: n(q.fleetId), unit_id: n(q.unitId), unit: n(q.unit), po: n(q.po), title: q.title, type: n(q.type), province: q.province, status: q.status, valid_days: q.validDays ?? 30, created_at: q.createdAt, sent_at: n(q.sentAt), decided_at: n(q.decidedAt), decision_note: n(q.decisionNote), job_id: n(q.jobId), from_job_id: n(q.fromJobId) }),
    fromRow: (r): Quote => ({ id: r.id as string, number: r.number as number, fleetId: (r.fleet_id as string) ?? undefined, unitId: (r.unit_id as string) ?? undefined, unit: (r.unit as string) ?? undefined, po: (r.po as string) ?? undefined, title: r.title as string, type: (r.type as Quote['type']) ?? undefined, province: r.province as Quote['province'], lines: [], status: r.status as Quote['status'], createdAt: r.created_at as string, sentAt: (r.sent_at as string) ?? undefined, decidedAt: (r.decided_at as string) ?? undefined, decisionNote: (r.decision_note as string) ?? undefined, validDays: (r.valid_days as number) ?? 30, jobId: (r.job_id as string) ?? undefined, fromJobId: (r.from_job_id as string) ?? undefined }) },
  { coll: 'requests', table: 'service_requests', key: (q: Request) => q.id,
    toRow: (q: Request) => ({ id: q.id, fleet_id: n(q.fleetId), channel: q.channel, sender: q.from, body: q.text, guess: n(q.guess), status: q.status, job_id: n(q.jobId), received_at: q.receivedAt }),
    fromRow: (r): Request => ({ id: r.id as string, channel: r.channel as Request['channel'], from: (r.sender as string) ?? '', fleetId: (r.fleet_id as string) ?? undefined, text: r.body as string, receivedAt: r.received_at as string, status: r.status as Request['status'], jobId: (r.job_id as string) ?? undefined, guess: (r.guess as Request['guess']) ?? undefined }) },
  { coll: 'payments', table: 'payments', key: (p: Payment) => p.id, appendOnly: true,
    toRow: (p: Payment) => ({ id: p.id, job_id: p.jobId, at: p.at, amount_cents: p.amountCents, method: p.method, ref: n(p.ref) }),
    fromRow: (r): Payment => ({ id: r.id as string, jobId: r.job_id as string, at: r.at as string, amountCents: r.amount_cents as number, method: r.method as Payment['method'], ref: (r.ref as string) ?? undefined }) },
  { coll: 'casings', table: 'casings', key: (c: Casing) => c.id,
    toRow: (c: Casing) => ({ id: c.id, fleet_id: n(c.fleetId), from_job_id: n(c.fromJobId), size: c.size, from_unit: n(c.fromUnit), status: c.status, retreader: n(c.retreader), removed_at: c.removedAt, sent_at: n(c.sentAt), credited_at: n(c.creditedAt), credit_cents: n(c.creditCents) }),
    fromRow: (r): Casing => ({ id: r.id as string, size: r.size as string, fromJobId: (r.from_job_id as string) ?? undefined, fromUnit: (r.from_unit as string) ?? undefined, fleetId: (r.fleet_id as string) ?? undefined, status: r.status as Casing['status'], removedAt: r.removed_at as string, sentAt: (r.sent_at as string) ?? undefined, creditedAt: (r.credited_at as string) ?? undefined, creditCents: (r.credit_cents as number) ?? undefined, retreader: (r.retreader as string) ?? undefined }) },
  { coll: 'stock', table: 'stock_levels', key: (s: StockLevel) => `${s.priceItemId}|${s.location}`, conflict: 'company_id,price_item_id,location',
    toRow: (s: StockLevel) => ({ price_item_id: s.priceItemId, location: s.location, qty: s.qty, min: s.min }),
    fromRow: (r): StockLevel => ({ priceItemId: r.price_item_id as string, location: r.location as string, qty: r.qty as number, min: r.min as number }) },
  { coll: 'rules', table: 'alert_rules', key: (x: Rule) => x.id, conflict: 'company_id,id',
    toRow: (x: Rule) => ({ id: x.id, enabled: x.on, threshold: n(x.threshold) }),
    fromRow: (r): Rule => ({ id: r.id as Rule['id'], on: r.enabled as boolean, threshold: (r.threshold as number) ?? undefined }) },
  { coll: 'bays', table: 'bays', key: (b: Bay) => b.id,
    toRow: (b: Bay) => ({ id: b.id, name: b.name }), fromRow: (r): Bay => ({ id: r.id as string, name: r.name as string }) },
  { coll: 'pm', table: 'pm_schedules', key: (p: PmSchedule) => p.id,
    toRow: (p: PmSchedule, ctx) => ({ id: p.id, unit_id: p.unitId, fleet_id: ctx.state.units.find(u => u.id === p.unitId)?.fleetId ?? null, task: p.task, every_km: n(p.everyKm), every_hours: n(p.everyHours), every_days: n(p.everyDays), last_km: n(p.lastKm), last_hours: n(p.lastHours), last_at: n(p.lastAt) }),
    fromRow: (r): PmSchedule => ({ id: r.id as string, unitId: r.unit_id as string, task: r.task as string, everyKm: (r.every_km as number) ?? undefined, everyHours: (r.every_hours as number) ?? undefined, everyDays: (r.every_days as number) ?? undefined, lastKm: (r.last_km as number) ?? undefined, lastHours: (r.last_hours as number) ?? undefined, lastAt: (r.last_at as string) ?? undefined }) },
  { coll: 'dvirs', table: 'dvirs', key: (d: Dvir) => d.id,
    toRow: (d: Dvir) => ({ id: d.id, fleet_id: d.fleetId, unit_id: d.unitId, driver_name: d.driver, at: d.at, odometer_km: n(d.odometerKm), items: d.items, status: d.status, job_id: n(d.jobId) }),
    fromRow: (r): Dvir => ({ id: r.id as string, unitId: r.unit_id as string, fleetId: r.fleet_id as string, driver: r.driver_name as string, at: r.at as string, odometerKm: (r.odometer_km as number) ?? undefined, items: (r.items as Dvir['items']) ?? [], jobId: (r.job_id as string) ?? undefined, status: r.status as Dvir['status'] }) },
  { coll: 'drivers', table: 'drivers', key: (d: Driver) => d.id,
    toRow: (d: Driver) => ({ id: d.id, fleet_id: d.fleetId, name: d.name, phone: n(d.phone), licence_class: n(d.licenceClass), licence_expires: n(d.licenceExpires), score: d.score }),
    fromRow: (r): Driver => ({ id: r.id as string, fleetId: r.fleet_id as string, name: r.name as string, phone: (r.phone as string) ?? undefined, licenceClass: (r.licence_class as string) ?? undefined, licenceExpires: (r.licence_expires as string) ?? undefined, score: (r.score as number) ?? 100, events: [], incidents: [] }) },
  { coll: 'fuel', table: 'fuel_entries', key: (f: FuelEntry) => f.id,
    toRow: (f: FuelEntry) => ({ id: f.id, fleet_id: f.fleetId, unit_id: f.unitId, at: f.at, litres: f.litres, cents: f.cents, odometer_km: f.odometerKm, vendor: n(f.vendor), card_last4: f.card ? (f.card.replace(/\D/g, '').slice(-4) || null) : null, flag: n(f.flag) }),
    fromRow: (r): FuelEntry => ({ id: r.id as string, fleetId: r.fleet_id as string, unitId: r.unit_id as string, at: r.at as string, litres: Number(r.litres), cents: r.cents as number, odometerKm: r.odometer_km as number, vendor: (r.vendor as string) ?? '', card: (r.card_last4 as string) ? `•••• ${r.card_last4}` : undefined, flag: (r.flag as string) ?? undefined }) },
  { coll: 'vendors', table: 'vendors', key: (v: Vendor) => v.id,
    toRow: (v: Vendor) => ({ id: v.id, name: v.name, email: n(v.email), phone: n(v.phone), lead_days: v.leadDays }),
    fromRow: (r): Vendor => ({ id: r.id as string, name: r.name as string, email: (r.email as string) ?? undefined, phone: (r.phone as string) ?? undefined, leadDays: r.lead_days as number, prices: {} }) },
  { coll: 'pos', table: 'purchase_orders', key: (p: PurchaseOrder) => p.id,
    toRow: (p: PurchaseOrder) => { const row: Row = { id: p.id, number: p.number, vendor_id: p.vendorId, auto: !!p.auto, created_at: p.createdAt }; if (p.status !== 'received') row.status = p.status; return row; },
    fromRow: (r): PurchaseOrder => ({ id: r.id as string, number: r.number as number, vendorId: r.vendor_id as string, status: r.status === 'cancelled' ? 'draft' : (r.status as PurchaseOrder['status']), createdAt: r.created_at as string, auto: r.auto as boolean, lines: [] }) },
  { coll: 'geofences', table: 'geofences', key: (g: Geofence) => g.id,
    toRow: (g: Geofence) => ({ id: g.id, fleet_id: n(g.fleetId), name: g.name, lat: g.lat, lng: g.lng, radius_km: g.radiusKm, kind: g.kind }),
    fromRow: (r): Geofence => ({ id: r.id as string, fleetId: (r.fleet_id as string) ?? undefined, name: r.name as string, lat: r.lat as number, lng: r.lng as number, radiusKm: Number(r.radius_km), kind: r.kind as Geofence['kind'] }) },
  { coll: 'time', table: 'time_entries', key: (t: TimeEntry) => t.id,
    toRow: (t: TimeEntry) => ({ id: t.id, job_id: t.jobId, tech_name: t.techName, task: t.task, started_at: t.start, ended_at: n(t.end) }),
    fromRow: (r): TimeEntry => ({ id: r.id as string, jobId: r.job_id as string, techName: (r.tech_name as string) ?? '', task: r.task as string, start: r.started_at as string, end: (r.ended_at as string) ?? undefined }) },
  { coll: 'tires', table: 'tires', key: (t: Tire) => t.id,
    toRow: (t: Tire) => ({ id: t.id, dot: t.dot, brand: t.brand, model: n(t.model), size: t.size, load_range: n(t.loadRange), kind: t.kind, retreads: t.retreads,
      cost_cents: t.costCents, status: t.status, fleet_id: n(t.fleetId), unit_id: n(t.unitId), pos_key: n(t.posKey), mounted_km: n(t.mountedKm), km_run: t.kmRun, tread32: n(t.tread32), events: t.events }),
    fromRow: (r): Tire => ({ id: r.id as string, dot: r.dot as string, brand: r.brand as string, model: (r.model as string) ?? undefined, size: r.size as string, loadRange: (r.load_range as string) ?? undefined,
      kind: r.kind as Tire['kind'], retreads: r.retreads as number, costCents: r.cost_cents as number, status: r.status as Tire['status'], fleetId: (r.fleet_id as string) ?? undefined, unitId: (r.unit_id as string) ?? undefined,
      posKey: (r.pos_key as string) ?? undefined, mountedKm: (r.mounted_km as number) ?? undefined, kmRun: r.km_run as number, tread32: (r.tread32 as number) ?? undefined, events: (r.events as Tire['events']) ?? [] }) },
];

/** Child rows owned by a parent record; replaced as a set when the parent's children change. */
export interface ChildSet { coll: keyof State; table: string; parentCol: string; parentKey: (p: any) => string; rows: (p: any, ctx: Ctx) => Row[]; editable: (p: any) => boolean }
export const CHILDREN: ChildSet[] = [
  { coll: 'jobs', table: 'job_lines', parentCol: 'job_id', parentKey: (j: Job) => j.id, editable: (j: Job) => !FROZEN.includes(j.status),
    rows: (j: Job) => j.lines.map((l: JobLine, i) => ({ id: l.id, job_id: j.id, price_item_id: n(l.priceItemId), description: l.description, qty: l.qty, unit_price_cents: l.unitPriceCents, taxable: l.taxable, evidence: n(l.evidence), needs_review: !!l.needsReview, sort: i })) },
  { coll: 'jobs', table: 'torque_records', parentCol: 'job_id', parentKey: (j: Job) => j.id, editable: () => true,
    rows: (j: Job) => j.torque.map((t: TorqueRecord) => ({ job_id: j.id, axle: t.position.axle, axle_no: n(t.position.axleNo), side: t.position.side, pos: n(t.position.pos), value_ft_lb: t.valueFtLb, pattern: n(t.pattern), tech_name: n(t.techName), recorded_at: t.recordedAt, retorque_due_km: t.retorqueDueKm, retorque_confirmed_at: n(t.retorqueConfirmedAt), confirmed_by_tech: n(t.confirmedByTech) })) },
  { coll: 'quotes', table: 'quote_lines', parentCol: 'quote_id', parentKey: (q: Quote) => q.id, editable: (q: Quote) => q.status === 'draft',
    rows: (q: Quote) => q.lines.map((l: JobLine, i) => ({ id: l.id, quote_id: q.id, price_item_id: n(l.priceItemId), description: l.description, qty: l.qty, unit_price_cents: l.unitPriceCents, taxable: l.taxable, sort: i })) },
  { coll: 'pos', table: 'po_lines', parentCol: 'po_id', parentKey: (p: PurchaseOrder) => p.id, editable: (p: PurchaseOrder) => p.status === 'draft',
    rows: (p: PurchaseOrder) => p.lines.map(l => ({ po_id: p.id, price_item_id: l.priceItemId, qty: l.qty, cost_cents: l.costCents, location: l.location })) },
  { coll: 'vendors', table: 'vendor_prices', parentCol: 'vendor_id', parentKey: (v: Vendor) => v.id, editable: () => true,
    rows: (v: Vendor) => Object.entries(v.prices ?? {}).map(([pid, cents]) => ({ vendor_id: v.id, price_item_id: pid, cost_cents: cents })) },
];

/** Attach child rows back onto parents after loading. */
export function attachChildren(s: State, rows: Record<string, Row[]>): State {
  const by = (t: string, col: string) => { const m = new Map<string, Row[]>(); for (const r of rows[t] ?? []) { const k = r[col] as string; (m.get(k) ?? m.set(k, []).get(k)!).push(r); } return m; };
  const jl = by('job_lines', 'job_id'), tq = by('torque_records', 'job_id'), ql = by('quote_lines', 'quote_id'), pl = by('po_lines', 'po_id'), vp = by('vendor_prices', 'vendor_id');
  const line = (r: Row): JobLine => ({ id: r.id as string, priceItemId: (r.price_item_id as string) ?? undefined, description: r.description as string, qty: Number(r.qty), unitPriceCents: r.unit_price_cents as number, taxable: r.taxable as boolean, evidence: (r.evidence as string) ?? undefined, needsReview: !!r.needs_review });
  const sort = (a: Row, b: Row) => ((a.sort as number) ?? 0) - ((b.sort as number) ?? 0);
  return {
    ...s,
    jobs: s.jobs.map(j => ({ ...j, lines: (jl.get(j.id) ?? []).sort(sort).map(line), torque: (tq.get(j.id) ?? []).map(r => ({ position: { axle: r.axle as TorqueRecord['position']['axle'], axleNo: (r.axle_no as number) ?? undefined, side: r.side as 'left' | 'right', pos: (r.pos as 'inner' | 'outer') ?? undefined }, valueFtLb: r.value_ft_lb as number, pattern: (r.pattern as TorqueRecord['pattern']) ?? undefined, techName: (r.tech_name as string) ?? undefined, recordedAt: r.recorded_at as string, retorqueDueKm: r.retorque_due_km as number, retorqueConfirmedAt: (r.retorque_confirmed_at as string) ?? undefined, confirmedByTech: (r.confirmed_by_tech as string) ?? undefined })) })),
    quotes: s.quotes.map(q => ({ ...q, lines: (ql.get(q.id) ?? []).sort(sort).map(line) })),
    pos: s.pos.map(p => ({ ...p, lines: (pl.get(p.id) ?? []).map(r => ({ priceItemId: r.price_item_id as string, qty: r.qty as number, costCents: r.cost_cents as number, location: r.location as string })) })),
    vendors: s.vendors.map(v => ({ ...v, prices: Object.fromEntries((vp.get(v.id) ?? []).map(r => [r.price_item_id as string, r.cost_cents as number])) })),
  };
}
