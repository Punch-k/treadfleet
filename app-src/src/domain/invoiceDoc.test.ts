import { describe, expect, it } from 'vitest';
import * as lib from 'pdf-lib';
import { buildInvoicePdf, safeText, type InvoiceDoc } from '../../supabase/functions/_shared/invoicePdf';

const doc: InvoiceDoc = {
  lang: 'fr', company: { name: 'Pneus Prairie Ltée', gst: '123456789 RT0001', qst: '1234567890 TQ0001' },
  invoiceNo: 'PT-1042', date: '29 décembre 2026', jobNo: 1042, billTo: { name: 'Transport Érable', email: 'ap@erable.ca' },
  unit: '4321', po: 'PO-889', lines: Array.from({ length: 60 }, (_, i) => ({ description: `Pneu 11R22.5 Michelin X Multi D — position ${i} ✓ 🚚`, qty: 1, unitCents: 68000, amountCents: 68000 })),
  subtotalCents: 4080000, taxes: [{ label: 'TPS 5 %', amountCents: 204000 }, { label: 'TVQ 9,975 %', amountCents: 406980 }], totalCents: 4690980,
  paidCents: 100000, tireChanges: [{ position: 'steer1-L', off: 'DOT YN1XHRT1525', reason: 'Danger routier', on: 'DOT UXK9L0P2026' }],
};

describe('invoice PDF', () => {
  it('builds a multi-page bilingual PDF without crashing on characters Helvetica cannot draw', async () => {
    const bytes = await buildInvoicePdf(doc, lib);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const back = await lib.PDFDocument.load(bytes);
    expect(back.getPageCount()).toBeGreaterThan(1);
    expect(back.getTitle()).toContain('PT-1042');
  });
  it('keeps French accents and replaces emoji/check marks', () => {
    expect(safeText('Ltée · Érable — ✓🚚')).toBe('Ltée · Érable — ???');
  });
});
