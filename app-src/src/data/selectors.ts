// Derived numbers used across dashboards, lists and reports.
import type { Job } from '../domain/types';
import { totals } from '../domain/invoice';
import type { State } from '../store';
import { positionsFor, posKey, wearForecast } from '../domain/fleet';
import { checkTorque } from '../domain/specs';

export type InvStatus = 'draft' | 'to_approve' | 'approved' | 'sent' | 'overdue' | 'paid';
export function invStatus(j: Job, now = Date.now()): InvStatus | null {
  if (!j.lines.length) return null;
  if (j.paidAt) return 'paid';
  if (j.status === 'sent' || (j.status === 'closed' && j.sentAt)) return j.dueAt && Date.parse(j.dueAt) < now ? 'overdue' : 'sent';
  if (j.status === 'approved') return 'approved';
  if (j.status === 'review') return 'to_approve';
  return 'draft';
}
export const jobTotal = (j: Job) => totals(j).totalCents;
export const jobSubtotal = (j: Job) => totals(j).subtotalCents;

export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const isToday = (iso?: string) => !!iso && Date.parse(iso) >= startOfDay() && Date.parse(iso) < startOfDay() + 864e5;

export function kpis(s: State, now = Date.now()) {
  const monthStart = new Date(now); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const open = s.jobs.filter(j => ['new', 'dispatched', 'recorded', 'review'].includes(j.status));
  const roadToday = s.jobs.filter(j => j.type === 'road_call' && (isToday(j.scheduledAt) || isToday(j.createdAt)));
  const toApprove = s.jobs.filter(j => j.status === 'review');
  const invoicedMTD = s.jobs.filter(j => j.approvedAt && Date.parse(j.approvedAt) >= monthStart.getTime()).reduce((a, j) => a + jobSubtotal(j), 0);
  const withTimes = s.jobs.filter(j => j.completedAt && j.sentAt).slice(0, 60);
  const avgHrs = withTimes.length ? withTimes.reduce((a, j) => a + (Date.parse(j.sentAt!) - Date.parse(j.completedAt!)) / 36e5, 0) / withTimes.length : 0;
  const overdue = s.jobs.filter(j => invStatus(j, now) === 'overdue');
  const receivable = s.jobs.filter(j => ['sent', 'overdue'].includes(invStatus(j, now) ?? '')).reduce((a, j) => a + jobTotal(j), 0);
  const retorqueDue = s.jobs.flatMap(j => j.torque.filter(t => !t.retorqueConfirmedAt).map(t => ({ job: j, t })));
  return { open, roadToday, toApprove, invoicedMTD, avgHrs, overdue, receivable, retorqueDue };
}

export function weeklyRevenue(s: State, weeks = 12, now = Date.now()) {
  const out: Array<{ week: string; invoiced: number; paid: number }> = [];
  const w0 = startOfDay(now) - ((new Date(now).getDay() + 6) % 7) * 864e5; // Monday
  for (let i = weeks - 1; i >= 0; i--) {
    const a = w0 - i * 7 * 864e5, b = a + 7 * 864e5;
    const inv = s.jobs.filter(j => j.approvedAt && Date.parse(j.approvedAt) >= a && Date.parse(j.approvedAt) < b).reduce((x, j) => x + jobSubtotal(j), 0);
    const paid = s.payments.filter(p => Date.parse(p.at) >= a && Date.parse(p.at) < b).reduce((x, p) => x + p.amountCents, 0);
    out.push({ week: new Date(a).toISOString().slice(5, 10), invoiced: Math.round(inv / 100), paid: Math.round(paid / 100) });
  }
  return out;
}

export function aging(s: State, now = Date.now()) {
  const b = { current: 0, d1_30: 0, d31_60: 0, d61p: 0 };
  for (const j of s.jobs) {
    const st = invStatus(j, now); if (st !== 'sent' && st !== 'overdue') continue;
    const late = j.dueAt ? (now - Date.parse(j.dueAt)) / 864e5 : 0; const v = jobTotal(j);
    if (late <= 0) b.current += v; else if (late <= 30) b.d1_30 += v; else if (late <= 60) b.d31_60 += v; else b.d61p += v;
  }
  return b;
}

export interface Alert { id: string; kind: 'low_tread' | 'torque_range' | 'po_missing' | 'retorque_overdue' | 'invoice_overdue' | 'low_stock'; text: { en: string; fr: string }; href: string; severity: 'high' | 'medium' }
export function alerts(s: State, now = Date.now()): Alert[] {
  const on = (id: Alert['kind']) => s.rules.find(r => r.id === id)?.on !== false;
  const th = (id: Alert['kind'], d: number) => s.rules.find(r => r.id === id)?.threshold ?? d;
  const out: Alert[] = [];
  if (on('low_tread')) for (const u of s.units) for (const p of positionsFor(u.config)) {
    const t = u.tires[posKey(p)]; if (t && t.tread32 <= th('low_tread', 4)) {
      const f = s.fleets.find(x => x.id === u.fleetId)?.name ?? '';
      out.push({ id: `lt-${u.id}-${posKey(p)}`, kind: 'low_tread', severity: t.tread32 <= 3 ? 'high' : 'medium', href: `/units/${u.id}`, text: { en: `${f} unit ${u.number}: ${posKey(p)} at ${t.tread32}/32`, fr: `${f} unité ${u.number} : ${posKey(p)} à ${t.tread32}/32` } });
    }
  }
  if (on('po_missing')) for (const j of s.jobs.filter(j => j.status === 'review')) {
    const f = s.fleets.find(x => x.id === j.fleetId); if (f?.poRequired && !j.po?.trim()) out.push({ id: `po-${j.id}`, kind: 'po_missing', severity: 'medium', href: `/jobs/${j.id}`, text: { en: `Job ${j.number} (${f.name}) needs a PO before approval`, fr: `Le travail ${j.number} (${f.name}) exige un BC avant approbation` } });
  }
  if (on('invoice_overdue')) for (const j of s.jobs.filter(j => invStatus(j, now) === 'overdue')) {
    const days = Math.round((now - Date.parse(j.dueAt!)) / 864e5); const f = s.fleets.find(x => x.id === j.fleetId)?.name ?? '';
    if (days >= 0) out.push({ id: `od-${j.id}`, kind: 'invoice_overdue', severity: days > th('invoice_overdue', 30) ? 'high' : 'medium', href: `/invoices?f=overdue`, text: { en: `${j.invoiceNo} to ${f} is ${days} days overdue`, fr: `${j.invoiceNo} (${f}) en retard de ${days} jours` } });
  }
  if (on('low_stock')) {
    for (const st of s.stock.filter(x => x.min > 0 && x.qty < x.min)) {
      const p = s.prices.find(x => x.id === st.priceItemId); if (!p) continue;
      out.push({ id: `ls-${st.priceItemId}-${st.location}`, kind: 'low_stock', severity: st.qty === 0 ? 'high' : 'medium', href: '/inventory', text: { en: `${st.location}: ${p.description} at ${st.qty} (min ${st.min})`, fr: `${st.location} : ${p.description} à ${st.qty} (min ${st.min})` } });
    }
  }
  if (on('retorque_overdue')) {
    const hrs = th('retorque_overdue', 24);
    for (const j of s.jobs) for (const t of j.torque) if (!t.retorqueConfirmedAt && (now - Date.parse(t.recordedAt)) / 36e5 > hrs) {
      out.push({ id: `rt-${j.id}-${posKey(t.position)}`, kind: 'retorque_overdue', severity: 'high', href: '/compliance', text: { en: `Re-torque not confirmed: job ${j.number}, ${posKey(t.position)}`, fr: `Resserrage non confirmé : travail ${j.number}, ${posKey(t.position)}` } });
    }
  }
  if (on('torque_range')) for (const j of s.jobs) {
    const unit = s.units.find(u => u.id === j.unitId) ?? s.units.find(u => u.fleetId === j.fleetId && u.number === j.unit);
    for (const t of j.torque) {
      const c = checkTorque(t.valueFtLb, unit?.mount);
      const bad = c.status === 'low' || c.status === 'high' || (c.status === 'unknown-system' && (t.valueFtLb < 300 || t.valueFtLb > 900));
      if (bad) out.push({ id: `tr-${j.id}-${posKey(t.position)}`, kind: 'torque_range', severity: 'high', href: `/jobs/${j.id}`, text: { en: `Job ${j.number}: ${c.status === 'unknown-system' ? `torque ${t.valueFtLb} ft-lb is outside 300-900` : c.message}`, fr: `Travail ${j.number} : couple ${t.valueFtLb} lb-pi hors spécification${c.spec ? ` ${c.spec.minFtLb}-${c.spec.maxFtLb}` : ''}` } });
    }
  }
  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));
}

export function tireForecasts(s: State, limit = 4) {
  const out: Array<{ unitId: string; unit: string; fleet: string; posKey: string; current?: number; rate?: number; due?: string }> = [];
  for (const u of s.units) {
    const byPos: Record<string, typeof u.readings> = {};
    for (const r of u.readings) (byPos[r.posKey] ??= []).push(r);
    for (const [pk, rs] of Object.entries(byPos)) {
      const f = wearForecast(rs, limit);
      if (f.dueDate) out.push({ unitId: u.id, unit: u.number, fleet: s.fleets.find(x => x.id === u.fleetId)?.name ?? '', posKey: pk, current: f.current, rate: f.ratePer30d, due: f.dueDate });
    }
  }
  return out.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
}

export const money = (cents: number, lang: 'en' | 'fr' = 'en', dp = 0) =>
  (cents / 100).toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: dp, minimumFractionDigits: dp });
