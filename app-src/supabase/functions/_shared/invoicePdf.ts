// Invoice PDF, shared by the app (download) and the send-invoice function (email attachment).
// Pure data in, PDF bytes out. pdf-lib (MIT) is passed in so the same file runs in Vite and in Deno.
// Standard Helvetica (WinAnsi) covers English and French, including é è à ç ô and ’ « ».

export interface InvoiceDoc {
  lang: 'en' | 'fr';
  company: { name: string; address?: string; phone?: string; email?: string; gst?: string; qst?: string };
  invoiceNo?: string; date: string; due?: string; jobNo: number | string;
  billTo: { name: string; email?: string; address?: string };
  unit?: string; po?: string; location?: string; tech?: string;
  lines: Array<{ description: string; qty: number; unitCents: number; amountCents: number }>;
  subtotalCents: number; taxes: Array<{ label: string; amountCents: number }>; totalCents: number;
  paidCents?: number;
  tireChanges?: Array<{ position: string; off?: string; reason?: string; on?: string }>;
  torque?: Array<{ position: string; ftLb: number; tech?: string; retorque?: string }>;
  signedBy?: string; payUrl?: string;
}

// deno-lint-ignore no-explicit-any
type PdfLib = any;

const T = {
  en: { invoice: 'Invoice', draft: '(draft)', date: 'Date', due: 'Due', job: 'Job', billTo: 'Bill to', unit: 'Unit', loc: 'Location', tech: 'Technician', item: 'Item', qty: 'Qty', price: 'Price', amount: 'Amount', subtotal: 'Subtotal', total: 'Total', paid: 'Paid', balance: 'Balance due', tires: 'Tire changes', off: 'Off', on: 'On', reason: 'Reason', torque: 'Torque record', retorque: 'Re-torque', signed: 'Signed by', pay: 'Pay online', thanks: 'Thank you for your business. Please quote the invoice number with payment.', page: 'Page', gst: 'GST/HST reg.', qst: 'QST reg.' },
  fr: { invoice: 'Facture', draft: '(brouillon)', date: 'Date', due: 'Échéance', job: 'Travail', billTo: 'Facturer à', unit: 'Unité', loc: 'Lieu', tech: 'Technicien', item: 'Article', qty: 'Qté', price: 'Prix', amount: 'Montant', subtotal: 'Sous-total', total: 'Total', paid: 'Payé', balance: 'Solde dû', tires: 'Changements de pneus', off: 'Retiré', on: 'Installé', reason: 'Raison', torque: 'Registre de couple', retorque: 'Resserrage', signed: 'Signé par', pay: 'Payer en ligne', thanks: 'Merci de votre confiance. Veuillez indiquer le numéro de facture avec le paiement.', page: 'Page', gst: 'TPS/TVH n°', qst: 'TVQ n°' },
};

/** Characters Helvetica/WinAnsi cannot draw are replaced, never allowed to crash the PDF. */
export function safeText(s: unknown): string {
  return String(s ?? '').replace(/[\u2010-\u2013]/g, '-').replace(/[^\x20-\x7E\u00A0-\u00FF\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC]/g, '?');
}
export const money = (cents: number, lang: 'en' | 'fr') =>
  (cents / 100).toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD' }).replace(/\u202F|\u00A0/g, ' ');

export async function buildInvoicePdf(doc: InvoiceDoc, lib: PdfLib): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = lib;
  const t = T[doc.lang];
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${t.invoice} ${doc.invoiceNo ?? ''} · ${doc.company.name}`); pdf.setCreator('TreadFleet'); pdf.setProducer('TreadFleet');
  const font = await pdf.embedFont(StandardFonts.Helvetica); const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 612, H = 792, M = 48, ink = rgb(0.11, 0.14, 0.2), muted = rgb(0.42, 0.45, 0.52), line = rgb(0.86, 0.87, 0.9), accent = rgb(0.83, 0.6, 0.16);
  let page = pdf.addPage([W, H]); let y = H - M; const pages = [page];

  const text = (s: string, x: number, size = 10, f = font, color = ink) => page.drawText(safeText(s), { x, y, size, font: f, color });
  const right = (s: string, xr: number, size = 10, f = font, color = ink) => { const v = safeText(s); page.drawText(v, { x: xr - f.widthOfTextAtSize(v, size), y, size, font: f, color }); };
  const wrap = (s: string, width: number, size = 10, f = font) => {
    const words = safeText(s).split(/\s+/); const out: string[] = []; let cur = '';
    for (const w of words) { const next = cur ? `${cur} ${w}` : w; if (f.widthOfTextAtSize(next, size) > width && cur) { out.push(cur); cur = w; } else cur = next; }
    if (cur) out.push(cur); return out.length ? out : [''];
  };
  const need = (h: number) => { if (y - h < M + 30) { page = pdf.addPage([W, H]); pages.push(page); y = H - M; } };
  const rule = () => { page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.6, color: line }); };

  // header
  page.drawRectangle({ x: M, y: y - 2, width: 6, height: 22, color: accent });
  text(doc.company.name, M + 14, 16, bold); right(`${t.invoice} ${doc.invoiceNo ?? t.draft}`, W - M, 16, bold); y -= 20;
  const left = [doc.company.address, [doc.company.phone, doc.company.email].filter(Boolean).join(' · '), doc.company.gst && `${t.gst} ${doc.company.gst}`, doc.company.qst && `${t.qst} ${doc.company.qst}`].filter(Boolean) as string[];
  const rightCol = [`${t.date}: ${doc.date}`, doc.due && `${t.due}: ${doc.due}`, `${t.job}: ${doc.jobNo}`].filter(Boolean) as string[];
  for (let i = 0; i < Math.max(left.length, rightCol.length); i++) { if (left[i]) text(left[i], M + 14, 9, font, muted); if (rightCol[i]) right(rightCol[i], W - M, 9, font, muted); y -= 13; }
  y -= 10;
  // parties
  text(t.billTo, M, 9, bold, muted); y -= 14; text(doc.billTo.name, M, 11, bold); y -= 13;
  if (doc.billTo.email) { text(doc.billTo.email, M, 9, font, muted); y -= 12; }
  if (doc.billTo.address) { text(doc.billTo.address, M, 9, font, muted); y -= 12; }
  const facts = [[t.unit, doc.unit], ['PO', doc.po], [t.loc, doc.location], [t.tech, doc.tech]].filter(([, v]) => v);
  let fy = y + 13 + (doc.billTo.email ? 12 : 0) + (doc.billTo.address ? 12 : 0) + 14;
  for (const [k, v] of facts) { const yy = y; y = fy; right(`${k}: ${v}`, W - M, 9); fy -= 12; y = yy; }
  y = Math.min(y, fy) - 16;

  // lines
  const cQty = W - M - 200, cPrice = W - M - 90, cAmt = W - M, descW = cQty - M - 40;
  text(t.item, M, 9, bold, muted); right(t.qty, cQty, 9, bold, muted); right(t.price, cPrice, 9, bold, muted); right(t.amount, cAmt, 9, bold, muted); y -= 6; rule(); y -= 12;
  for (const l of doc.lines) {
    const rows = wrap(l.description, descW); need(rows.length * 12 + 6);
    text(rows[0], M); right(String(l.qty), cQty); right(money(l.unitCents, doc.lang), cPrice); right(money(l.amountCents, doc.lang), cAmt); y -= 12;
    for (const r of rows.slice(1)) { text(r, M); y -= 12; }
    y -= 3;
  }
  rule(); y -= 14;
  // totals
  const tot = (k: string, v: string, b = false, size = 10) => { need(16); right(k, cPrice, size, b ? bold : font, b ? ink : muted); right(v, cAmt, size, b ? bold : font); y -= size + 5; };
  tot(t.subtotal, money(doc.subtotalCents, doc.lang));
  for (const x of doc.taxes) tot(x.label, money(x.amountCents, doc.lang));
  tot(t.total, money(doc.totalCents, doc.lang), true, 13);
  if (doc.paidCents) { tot(t.paid, `-${money(doc.paidCents, doc.lang)}`); tot(t.balance, money(doc.totalCents - doc.paidCents, doc.lang), true, 12); }
  if (doc.payUrl) { need(18); y -= 4; right(`${t.pay}: ${doc.payUrl}`, cAmt, 9, bold, accent); y -= 14; }

  // tire changes
  if (doc.tireChanges?.length) {
    need(40); y -= 10; text(t.tires, M, 10, bold); y -= 14;
    for (const c of doc.tireChanges) { need(13); text(c.position, M, 9, bold); text([c.off && `${t.off} ${c.off}`, c.reason && `(${c.reason})`, c.on && `· ${t.on} ${c.on}`].filter(Boolean).join(' '), M + 90, 9); y -= 12; }
  }
  if (doc.torque?.length) {
    need(40); y -= 10; text(t.torque, M, 10, bold); y -= 14;
    for (const r of doc.torque) { need(13); text(r.position, M, 9, bold); text(`${r.ftLb} ft-lb`, M + 150, 9); if (r.tech) text(r.tech, M + 230, 9, font, muted); if (r.retorque) right(`${t.retorque}: ${r.retorque}`, W - M, 9, font, muted); y -= 12; }
  }
  if (doc.signedBy) { need(20); y -= 10; text(`${t.signed} ${doc.signedBy}`, M, 9, font, muted); y -= 12; }
  need(24); y -= 14; for (const r of wrap(t.thanks, W - 2 * M, 9)) { text(r, M, 9, font, muted); y -= 12; }

  pages.forEach((p, i) => { const s = `${t.page} ${i + 1}/${pages.length}`; p.drawText(s, { x: W - M - font.widthOfTextAtSize(s, 8), y: M - 20, size: 8, font, color: muted }); });
  return await pdf.save();
}
