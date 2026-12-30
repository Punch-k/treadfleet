// National accounts: contract pricing per fleet, payment terms, and monthly statements with aging.
import type { Fleet, Job, PriceItem } from './types';
import type { Payment } from './fleet';
import { totals } from './invoice';

/** The price this fleet pays for an item: its contract price if it has one, else the list price. */
export function priceFor(item: PriceItem, fleet?: Fleet | null): number {
  const c = fleet?.contractPrices?.[item.id];
  return typeof c === 'number' && c >= 0 ? c : item.priceCents;
}

/** Price list as seen by one fleet (contract prices applied), so the line builder needs no special cases. */
export function priceListFor(list: PriceItem[], fleet?: Fleet | null): PriceItem[] {
  if (!fleet?.contractPrices || !Object.keys(fleet.contractPrices).length) return list;
  return list.map(i => (fleet.contractPrices![i.id] !== undefined ? { ...i, priceCents: priceFor(i, fleet) } : i));
}

/** Payment terms in days: the fleet's setting, else "Net N" in its notes (older data), else 30. */
export function termsDays(fleet?: Fleet | null): number {
  if (fleet?.termsDays !== undefined && fleet.termsDays >= 0) return fleet.termsDays;
  const m = fleet?.notes?.match(/net\s*(\d+)/i);
  return m ? +m[1] : 30;
}

/** Checks a PO against the fleet's rules. Returns an error message key or null. */
export function poProblem(fleet: Fleet | undefined, po: string | undefined): 'missing' | 'format' | null {
  if (!fleet) return null;
  const p = (po ?? '').trim();
  if (!p) return fleet.poRequired ? 'missing' : null;
  if (fleet.poPattern) { try { if (!new RegExp(fleet.poPattern).test(p)) return 'format'; } catch { /* bad pattern: don't block */ } }
  return null;
}

export interface StatementLine { date: string; kind: 'invoice' | 'payment'; ref: string; detail: string; chargeCents: number; creditCents: number; balanceCents: number; dueAt?: string }
export interface Aging { current: number; d1_30: number; d31_60: number; d61_90: number; d90: number }
export interface Statement { fleetId: string; from: string; to: string; openingCents: number; lines: StatementLine[]; closingCents: number; aging: Aging; invoicesInPeriod: number }

const invoiced = (j: Job) => !!j.invoiceNo && !!j.sentAt;

/**
 * Statement of account for one fleet over [from, to): opening balance, every invoice and payment in the period
 * with a running balance, closing balance, and aging of what is still owed at the end of the period.
 */
export function buildStatement(fleet: Fleet, jobs: Job[], payments: Payment[], from: Date, to: Date, lang: 'en' | 'fr' = 'en'): Statement {
  const W = lang === 'fr' ? { unit: 'Unité', eft: 'TEF', cheque: 'chèque', card: 'carte', other: 'autre' } : { unit: 'Unit', eft: 'EFT', cheque: 'cheque', card: 'card', other: 'other' };
  const f = from.getTime(), t = to.getTime();
  const fj = jobs.filter(j => j.fleetId === fleet.id && invoiced(j));
  const ids = new Set(fj.map(j => j.id));
  const pays = payments.filter(p => ids.has(p.jobId));
  const at = (s?: string) => (s ? Date.parse(s) : NaN);
  const total = (j: Job) => totals(j).totalCents;

  const opening = fj.filter(j => at(j.sentAt) < f).reduce((a, j) => a + total(j), 0) - pays.filter(p => at(p.at) < f).reduce((a, p) => a + p.amountCents, 0);
  const evts: Omit<StatementLine, 'balanceCents'>[] = [
    ...fj.filter(j => at(j.sentAt) >= f && at(j.sentAt) < t).map(j => ({ date: j.sentAt!, kind: 'invoice' as const, ref: j.invoiceNo!, detail: [j.unit && `${W.unit} ${j.unit}`, j.po && `PO ${j.po}`].filter(Boolean).join(' · '), chargeCents: total(j), creditCents: 0, dueAt: j.dueAt })),
    ...pays.filter(p => at(p.at) >= f && at(p.at) < t).map(p => ({ date: p.at, kind: 'payment' as const, ref: p.ref ?? p.method.toUpperCase(), detail: `${fj.find(j => j.id === p.jobId)?.invoiceNo ?? ''} · ${W[p.method]}`, chargeCents: 0, creditCents: p.amountCents })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'invoice' ? -1 : 1));
  let bal = opening;
  const lines = evts.map(e => { bal += e.chargeCents - e.creditCents; return { ...e, balanceCents: bal }; });

  // aging: open amount per invoice (total minus its payments up to the end), bucketed by days past due at the end
  const aging: Aging = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0 };
  for (const j of fj.filter(j => at(j.sentAt) < t)) {
    const open = total(j) - pays.filter(p => p.jobId === j.id && at(p.at) < t).reduce((a, p) => a + p.amountCents, 0);
    if (open <= 0) continue;
    const late = Math.floor((t - (at(j.dueAt) || at(j.sentAt))) / 864e5);
    if (late <= 0) aging.current += open; else if (late <= 30) aging.d1_30 += open; else if (late <= 60) aging.d31_60 += open; else if (late <= 90) aging.d61_90 += open; else aging.d90 += open;
  }
  return { fleetId: fleet.id, from: from.toISOString(), to: to.toISOString(), openingCents: opening, lines, closingCents: bal, aging, invoicesInPeriod: lines.filter(l => l.kind === 'invoice').length };
}

/** Calendar month [start, next start) in local time. month is 0-11. */
export const monthRange = (year: number, month: number): [Date, Date] => [new Date(year, month, 1), new Date(year, month + 1, 1)];

/** Local calendar date (YYYY-MM-DD) of an ISO time, so an evening payment is not shown on the next day. */
export const localDay = (iso?: string) => { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** CSV of a statement for accounts payable systems. */
export function statementCsv(s: Statement): string {
  const q = (v: unknown) => { const x = String(v ?? ''); return /[",\n]/.test(x) || /^[=+\-@]/.test(x) ? `"${x.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : x; };
  const c = (n: number) => (n / 100).toFixed(2);
  const rows = [['Date', 'Type', 'Reference', 'Detail', 'Due', 'Charge', 'Credit', 'Balance'], [localDay(s.from), 'opening', '', 'Opening balance', '', '', '', c(s.openingCents)],
    ...s.lines.map(l => [localDay(l.date), l.kind, l.ref, l.detail, localDay(l.dueAt), l.chargeCents ? c(l.chargeCents) : '', l.creditCents ? c(l.creditCents) : '', c(l.balanceCents)])];
  return rows.map(r => r.map(q).join(',')).join('\n') + '\n';
}
