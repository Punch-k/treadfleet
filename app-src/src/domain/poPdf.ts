// Purchase order PDF (to the supplier). Same look as invoices and statements.
import { money, safeText } from '../../supabase/functions/_shared/invoicePdf';

export interface PoDoc { lang: 'en' | 'fr'; company: { name: string; address?: string; phone?: string; email?: string }; vendor: { name: string; email?: string }; number: number; date: string; lines: Array<{ code?: string; description: string; qty: number; costCents: number; location: string }> }
const T = { en: { po: 'Purchase order', to: 'Supplier', date: 'Date', item: 'Item', qty: 'Qty', cost: 'Unit cost', amt: 'Amount', ship: 'Deliver to', total: 'Total (before tax)', note: 'Please confirm price and delivery date by reply. Quote this PO number on your invoice.' },
  fr: { po: 'Bon de commande', to: 'Fournisseur', date: 'Date', item: 'Article', qty: 'Qté', cost: 'Coût unitaire', amt: 'Montant', ship: 'Livrer à', total: 'Total (avant taxes)', note: 'Veuillez confirmer le prix et la date de livraison. Indiquez ce numéro de BC sur votre facture.' } };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- pdf-lib module passed in (lazy-loaded)
export async function buildPoPdf(d: PoDoc, lib: any): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = lib; const t = T[d.lang]; const m = (c: number) => money(c, d.lang);
  const pdf = await PDFDocument.create(); pdf.setTitle(`${t.po} PO-${d.number} · ${d.company.name}`); pdf.setCreator('TreadFleet');
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 612, H = 792, M = 48, ink = rgb(0.11, 0.14, 0.2), muted = rgb(0.42, 0.45, 0.52), rule = rgb(0.86, 0.87, 0.9), accent = rgb(0.83, 0.6, 0.16);
  let page = pdf.addPage([W, H]); let y = H - M;
  const txt = (s: unknown, x: number, o: { size?: number; f?: typeof font; color?: unknown; right?: boolean } = {}) => { const str = safeText(s); const size = o.size ?? 9; const f = o.f ?? font; page.drawText(str, { x: o.right ? x - f.widthOfTextAtSize(str, size) : x, y, size, font: f, color: o.color ?? ink }); };
  const fit = (s: string, w: number) => { let x = safeText(s); while (x.length > 1 && font.widthOfTextAtSize(x, 9) > w) x = x.slice(0, -2) + '…'; return x; };
  page.drawRectangle({ x: M, y: y - 20, width: 5, height: 24, color: accent });
  y -= 14; txt(d.company.name, M + 14, { size: 16, f: bold }); txt(`${t.po} PO-${d.number}`, W - M, { size: 16, f: bold, right: true });
  y -= 20; for (const s of [d.company.address, [d.company.phone, d.company.email].filter(Boolean).join(' · ')].filter(Boolean)) { txt(s, M + 14, { color: muted }); y -= 12; }
  txt(`${t.date}: ${d.date}`, W - M, { color: muted, right: true }); y -= 22;
  txt(t.to, M, { f: bold, color: muted }); y -= 14; txt(d.vendor.name, M, { size: 11, f: bold }); y -= 12; if (d.vendor.email) { txt(d.vendor.email, M, { color: muted }); y -= 12; }
  y -= 14;
  const C = { item: M, ship: M + 280, qty: W - M - 150, cost: W - M - 70, amt: W - M };
  const head = () => { txt(t.item, C.item, { f: bold, color: muted, size: 8 }); txt(t.ship, C.ship, { f: bold, color: muted, size: 8 }); txt(t.qty, C.qty, { f: bold, color: muted, size: 8, right: true }); txt(t.cost, C.cost, { f: bold, color: muted, size: 8, right: true }); txt(t.amt, C.amt, { f: bold, color: muted, size: 8, right: true }); y -= 6; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: rule, thickness: 0.6 }); y -= 13; };
  head();
  let total = 0;
  for (const l of d.lines) {
    if (y < M + 80) { page = pdf.addPage([W, H]); y = H - M; head(); }
    const amt = Math.round(l.qty * l.costCents); total += amt;
    txt(fit(`${l.code ? `${l.code} · ` : ''}${l.description}`, 270), C.item); txt(fit(l.location, 120), C.ship, { color: muted }); txt(String(l.qty), C.qty, { right: true }); txt(m(l.costCents), C.cost, { right: true }); txt(m(amt), C.amt, { right: true }); y -= 14;
  }
  y -= 2; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: rule, thickness: 0.6 }); y -= 18;
  txt(m(total), C.amt, { size: 12, f: bold, right: true }); txt(t.total, C.amt - 12 - bold.widthOfTextAtSize(safeText(m(total)), 12), { size: 10, color: muted, right: true }); y -= 30;
  txt(t.note, M, { color: muted });
  return pdf.save();
}
