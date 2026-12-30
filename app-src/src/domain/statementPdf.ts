// Statement of account PDF (monthly billing for national accounts). Same look as the invoice PDF.
import { localDay, type Statement } from './accounts';
import { money, safeText } from '../../supabase/functions/_shared/invoicePdf';

export interface StatementDoc { lang: 'en' | 'fr'; company: { name: string; address?: string; phone?: string; email?: string; gst?: string }; fleet: { name: string; email?: string }; period: string; termsDays: number; st: Statement }

const T = {
  en: { title: 'Statement of account', period: 'Period', terms: 'Terms', net: 'Net', to: 'Account', date: 'Date', ref: 'Reference', detail: 'Detail', due: 'Due', charge: 'Charges', credit: 'Payments', bal: 'Balance', opening: 'Opening balance', closing: 'Balance owing', aging: 'Aging at end of period', cur: 'Current', d30: '1-30 days', d60: '31-60', d90: '61-90', d90p: 'Over 90', none: 'No activity this period.', page: 'Page', inv: 'Invoice', pay: 'Payment' },
  fr: { title: 'Relevé de compte', period: 'Période', terms: 'Conditions', net: 'Net', to: 'Compte', date: 'Date', ref: 'Référence', detail: 'Détail', due: 'Échéance', charge: 'Débits', credit: 'Paiements', bal: 'Solde', opening: "Solde d'ouverture", closing: 'Solde dû', aging: 'Âge des comptes en fin de période', cur: 'Courant', d30: '1-30 jours', d60: '31-60', d90: '61-90', d90p: 'Plus de 90', none: 'Aucune activité pendant la période.', page: 'Page', inv: 'Facture', pay: 'Paiement' },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- pdf-lib module passed in (lazy-loaded)
export async function buildStatementPdf(d: StatementDoc, lib: any): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = lib; const t = T[d.lang]; const m = (c: number) => money(c, d.lang);
  const pdf = await PDFDocument.create(); pdf.setTitle(`${t.title} · ${d.fleet.name} · ${d.period}`); pdf.setCreator('TreadFleet');
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 612, H = 792, M = 48, ink = rgb(0.11, 0.14, 0.2), muted = rgb(0.42, 0.45, 0.52), rule = rgb(0.86, 0.87, 0.9), accent = rgb(0.83, 0.6, 0.16);
  let page = pdf.addPage([W, H]); let y = H - M;
  const txt = (s: unknown, x: number, yy: number, o: { size?: number; f?: unknown; color?: unknown; right?: boolean } = {}) => {
    const str = safeText(s); const size = o.size ?? 9; const f = (o.f ?? font) as { widthOfTextAtSize(s: string, n: number): number };
    page.drawText(str, { x: o.right ? x - f.widthOfTextAtSize(str, size) : x, y: yy, size, font: f, color: o.color ?? ink });
  };
  const fit = (s: string, w: number, size = 9) => { let x = safeText(s); while (x.length > 1 && font.widthOfTextAtSize(x, size) > w) x = x.slice(0, -2) + '…'; return x; };
  // header
  page.drawRectangle({ x: M, y: y - 20, width: 5, height: 24, color: accent });
  txt(d.company.name, M + 14, y - 14, { size: 16, f: bold }); txt(t.title, W - M, y - 14, { size: 16, f: bold, right: true });
  y -= 34;
  for (const s of [d.company.address, [d.company.phone, d.company.email].filter(Boolean).join(' · '), d.company.gst && `GST/HST ${d.company.gst}`].filter(Boolean)) { txt(s, M + 14, y, { color: muted }); y -= 12; }
  let ry = H - M - 34; for (const s of [`${t.period}: ${d.period}`, `${t.terms}: ${t.net} ${d.termsDays}`]) { txt(s, W - M, ry, { color: muted, right: true }); ry -= 12; }
  y = Math.min(y, ry) - 12;
  txt(t.to, M, y, { color: muted, f: bold }); y -= 14; txt(d.fleet.name, M, y, { size: 11, f: bold }); y -= 12; if (d.fleet.email) { txt(d.fleet.email, M, y, { color: muted }); y -= 12; }
  y -= 14;
  const cols = { date: M, ref: M + 60, detail: M + 132, due: M + 290, charge: W - M - 116, credit: W - M - 58, bal: W - M };
  const head = () => { for (const [k, x, r] of [['date', cols.date, 0], ['ref', cols.ref, 0], ['detail', cols.detail, 0], ['due', cols.due, 0], ['charge', cols.charge, 1], ['credit', cols.credit, 1], ['bal', cols.bal, 1]] as const) txt((t as Record<string, string>)[k], x, y, { f: bold, color: muted, size: 8, right: !!r }); y -= 6; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: rule, thickness: 0.6 }); y -= 12; };
  head();
  const row = (date: string, ref: string, detail: string, due: string, ch: string, cr: string, bal: string, b = false) => {
    if (y < M + 120) { page = pdf.addPage([W, H]); y = H - M; head(); }
    const f = b ? bold : font;
    txt(date, cols.date, y, { f }); txt(fit(ref, 68), cols.ref, y, { f }); txt(fit(detail, 150), cols.detail, y, { f, color: b ? ink : muted }); txt(due, cols.due, y, { f, color: muted });
    txt(ch, cols.charge, y, { f, right: true }); txt(cr, cols.credit, y, { f, right: true }); txt(bal, cols.bal, y, { f, right: true }); y -= 14;
  };
  const day = localDay;
  row(day(d.st.from), '', t.opening, '', '', '', m(d.st.openingCents), true);
  if (!d.st.lines.length) { txt(t.none, cols.detail, y, { color: muted }); y -= 14; }
  for (const l of d.st.lines) row(day(l.date), l.ref, `${l.kind === 'invoice' ? t.inv : t.pay}${l.detail ? ` · ${l.detail}` : ''}`, day(l.dueAt), l.chargeCents ? m(l.chargeCents) : '', l.creditCents ? m(l.creditCents) : '', m(l.balanceCents));
  y -= 4; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: rule, thickness: 0.6 }); y -= 18;
  txt(t.closing, cols.bal - 12 - bold.widthOfTextAtSize(safeText(m(d.st.closingCents)), 12), y, { size: 12, f: bold, right: true }); txt(m(d.st.closingCents), cols.bal, y, { size: 12, f: bold, right: true }); y -= 30;
  // aging boxes
  txt(t.aging, M, y, { f: bold, size: 10 }); y -= 10;
  const a = d.st.aging; const buckets: Array<[string, number]> = [[t.cur, a.current], [t.d30, a.d1_30], [t.d60, a.d31_60], [t.d90, a.d61_90], [t.d90p, a.d90]];
  const bw = (W - 2 * M - 4 * 8) / 5;
  buckets.forEach(([label, v], i) => {
    const x = M + i * (bw + 8);
    page.drawRectangle({ x, y: y - 40, width: bw, height: 40, borderColor: rule, borderWidth: 0.8, color: i >= 3 && v > 0 ? rgb(0.99, 0.94, 0.92) : rgb(1, 1, 1) });
    txt(label, x + 8, y - 14, { color: muted, size: 8 }); txt(m(v), x + 8, y - 31, { f: bold, size: 10 });
  });
  const pages = pdf.getPages(); pages.forEach((p: typeof page, i: number) => { page = p; txt(`${t.page} ${i + 1}/${pages.length}`, W - M, 28, { color: muted, size: 8, right: true }); });
  return pdf.save();
}

export async function downloadStatement(d: StatementDoc, kind: 'pdf' | 'csv', csv?: string) {
  const name = `${safeText(d.fleet.name).replace(/[^\w-]+/g, '_')}_statement_${d.period.replace(/\s+/g, '_')}`;
  let blob: Blob;
  if (kind === 'csv') blob = new Blob([csv ?? ''], { type: 'text/csv' });
  else { const lib = await import('pdf-lib'); blob = new Blob([await buildStatementPdf(d, lib) as BlobPart], { type: 'application/pdf' }); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.${kind}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
