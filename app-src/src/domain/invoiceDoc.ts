// Turns a job into the plain InvoiceDoc the PDF builder draws (same builder as the email attachment).
import type { Company, Fleet, Job } from './types';
import type { Payment } from './fleet';
import type { InvoiceDoc } from '../../supabase/functions/_shared/invoicePdf';
import { lineTotal, totals } from './invoice';
import { positionLabel } from './lines';
import { REMOVAL_REASONS } from './tires';

const day = (iso: string | undefined, lang: 'en' | 'fr') => (iso ? new Date(iso).toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long' }) : undefined);

export function toInvoiceDoc(job: Job, company: Company, fleet: Fleet | undefined, lang: 'en' | 'fr', payments: Payment[] = [], payUrl?: string): InvoiceDoc {
  const tot = totals(job);
  const paid = payments.filter(p => p.jobId === job.id).reduce((a, p) => a + p.amountCents, 0);
  return {
    lang,
    company: { name: company.name, address: company.address, phone: company.phone, email: company.email, gst: company.gstNumber, qst: company.qstNumber },
    invoiceNo: job.invoiceNo, date: day(job.approvedAt ?? job.createdAt, lang)!, due: day(job.dueAt, lang), jobNo: job.number,
    billTo: { name: fleet?.name ?? '—', email: fleet?.apEmail },
    unit: job.unit, po: job.po, location: job.location, tech: job.techName,
    lines: job.lines.map(l => ({ description: l.description, qty: l.qty, unitCents: l.unitPriceCents, amountCents: lineTotal(l.qty, l.unitPriceCents) })),
    subtotalCents: tot.subtotalCents, taxes: tot.taxes.map(t => ({ label: t.label, amountCents: t.amountCents })), totalCents: tot.totalCents,
    paidCents: paid || undefined,
    tireChanges: (job.tireChanges ?? []).map(c => ({ position: c.posKey, off: c.offDot, reason: c.reason ? REMOVAL_REASONS[c.reason][lang] : undefined, on: c.onDot })),
    torque: job.torque.map(r => ({ position: positionLabel(r.position, lang), ftLb: r.valueFtLb, tech: r.techName, retorque: r.retorqueConfirmedAt ? (lang === 'fr' ? 'confirmé' : 'confirmed') : r.retorqueDueKm ? `${r.retorqueDueKm} km` : undefined })),
    signedBy: job.signature?.name, payUrl,
  };
}

/** Builds the PDF in the browser and downloads it. pdf-lib is loaded only when someone asks for a PDF. */
export async function downloadInvoicePdf(doc: InvoiceDoc, filename: string) {
  const [lib, { buildInvoicePdf }] = await Promise.all([import('pdf-lib'), import('../../supabase/functions/_shared/invoicePdf')]);
  const bytes = await buildInvoicePdf(doc, lib);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
