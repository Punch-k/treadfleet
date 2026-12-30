// Accounting exports: QuickBooks Online invoice import CSV, a generic invoice register (Sage, Xero, Excel)
// and a payments CSV. Pure functions over app data, so they work in demo and hosted mode with no keys.
import type { Company, Fleet, Job, PriceItem } from './types';
import type { Payment } from './fleet';
import { lineTotal, totals } from './invoice';
import { DEFAULT_TAX, type Province, type TaxComponent } from './tax';
import { localDay, termsDays } from './accounts';

/** CSV cell: quoted when needed; leading = + - @ neutralised so a spreadsheet never runs it as a formula. */
export const cell = (v: unknown) => {
  let x = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(x) && !/^-?\d+(\.\d+)?$/.test(x)) x = `'${x}`;
  return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
};
export const toCsv = (rows: unknown[][]) => rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
const d2 = (c: number) => (c / 100).toFixed(2);

/** QuickBooks Online Canada sales tax code names for a province's default taxes. */
export function qboTaxCode(p: Province, rates: Record<Province, TaxComponent[]> = DEFAULT_TAX): string {
  const codes = rates[p].map(c => c.code);
  if (codes.includes('HST')) return `HST ${p}`;
  if (codes.includes('QST')) return 'GST/QST QC';
  if (codes.includes('PST')) return `GST/PST ${p}`;
  return 'GST';
}

export interface ExportInput { company: Company; fleets: Fleet[]; jobs: Job[]; payments: Payment[]; prices: PriceItem[]; from: Date; to: Date }

const inRange = (iso: string | undefined, a: Date, b: Date) => !!iso && Date.parse(iso) >= a.getTime() && Date.parse(iso) < b.getTime();
const invoicesIn = (x: ExportInput) => x.jobs.filter(j => j.invoiceNo && inRange(j.sentAt ?? j.approvedAt, x.from, x.to)).sort((a, b) => (a.invoiceNo ?? '').localeCompare(b.invoiceNo ?? '', undefined, { numeric: true }));

/**
 * QuickBooks Online "Import invoices" CSV (one row per line item). Product/Service names are the price-list codes;
 * create matching items in QuickBooks once (or let the import create them).
 */
export function qboInvoicesCsv(x: ExportInput): string {
  const rates = DEFAULT_TAX;   // same rates the app uses for its totals
  const rows: unknown[][] = [['InvoiceNo', 'Customer', 'InvoiceDate', 'DueDate', 'Terms', 'Location', 'Memo', 'Item(Product/Service)', 'ItemDescription', 'ItemQuantity', 'ItemRate', 'ItemAmount', 'ItemTaxCode', 'Currency']];
  for (const j of invoicesIn(x)) {
    const f = x.fleets.find(v => v.id === j.fleetId);
    const memo = [j.unit && `Unit ${j.unit}`, j.po && `PO ${j.po}`, j.location].filter(Boolean).join(' · ');
    const code = qboTaxCode(j.province, rates);
    for (const l of j.lines) {
      const item = x.prices.find(p => p.id === l.priceItemId);
      rows.push([j.invoiceNo, f?.name ?? 'Unknown customer', localDay(j.sentAt ?? j.approvedAt), localDay(j.dueAt), `Net ${termsDays(f)}`, j.location ?? '', memo,
        item?.code ?? (l.unitPriceCents < 0 ? 'Credit' : 'Service'), l.description, l.qty, d2(l.unitPriceCents), d2(lineTotal(l.qty, l.unitPriceCents)), l.taxable ? code : 'Exempt', 'CAD']);
    }
  }
  return toCsv(rows);
}

/** One row per invoice with tax split out: imports into Sage 50 / Sage Accounting, Xero or any spreadsheet. */
export function invoiceRegisterCsv(x: ExportInput): string {
  const rows: unknown[][] = [['Invoice', 'Date', 'Due', 'Customer', 'Customer email', 'Unit', 'PO', 'Province', 'Subtotal', 'GST/HST', 'PST/QST', 'Total', 'Paid', 'Balance', 'Status']];
  const rates = DEFAULT_TAX;   // same rates the app uses for its totals
  for (const j of invoicesIn(x)) {
    const f = x.fleets.find(v => v.id === j.fleetId); const t = totals(j, rates);
    const fed = t.taxes.filter(v => v.code === 'GST' || v.code === 'HST').reduce((a, v) => a + v.amountCents, 0);
    const prov = t.taxes.filter(v => v.code === 'PST' || v.code === 'QST' || v.code === 'RST').reduce((a, v) => a + v.amountCents, 0);
    const paid = x.payments.filter(p => p.jobId === j.id).reduce((a, p) => a + p.amountCents, 0);
    rows.push([j.invoiceNo, localDay(j.sentAt ?? j.approvedAt), localDay(j.dueAt), f?.name ?? '', f?.apEmail ?? '', j.unit ?? '', j.po ?? '', j.province, d2(t.subtotalCents), d2(fed), d2(prov), d2(t.totalCents), d2(paid), d2(t.totalCents - paid), j.paidAt ? 'paid' : j.sentAt ? 'sent' : 'approved']);
  }
  return toCsv(rows);
}

/** Payments received in the period (for bank reconciliation / QuickBooks "Receive payment"). */
export function paymentsCsv(x: ExportInput): string {
  const rows: unknown[][] = [['Date', 'Invoice', 'Customer', 'Amount', 'Method', 'Reference']];
  for (const p of x.payments.filter(p => inRange(p.at, x.from, x.to)).sort((a, b) => a.at.localeCompare(b.at))) {
    const j = x.jobs.find(v => v.id === p.jobId); const f = x.fleets.find(v => v.id === j?.fleetId);
    rows.push([localDay(p.at), j?.invoiceNo ?? '', f?.name ?? '', d2(p.amountCents), p.method, p.ref ?? '']);
  }
  return toCsv(rows);
}

export function downloadText(name: string, text: string, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
