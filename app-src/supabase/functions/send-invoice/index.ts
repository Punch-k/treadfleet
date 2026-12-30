// send-invoice: the technician (or office) sends an invoice from the truck. One call does it all:
//   1. public.send_invoice() numbers it and marks it sent (all safety checks run in the database, as the caller).
//   2. If the shop has connected Stripe, a card payment link for the exact total is created on the shop's own account.
//   3. The fleet's accounts-payable inbox gets the email with the PDF attached; the office gets a copy (Bcc).
//   The fleet also sees it in its portal straight away, because the portal reads the same row.
//   POST { job_id } with the caller's Supabase JWT.
// Secrets: RESEND_API_KEY, INVOICE_FROM (e.g. "Prairie Tire Service <invoices@yourdomain.ca>"), optional STRIPE_SECRET_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import * as pdfLib from 'npm:pdf-lib@1.17.1';
import { buildInvoicePdf, money, type InvoiceDoc } from '../_shared/invoicePdf.ts';
import { computeTax, DEFAULT_TAX, type Province } from '../_shared/tax.ts';
import { stripe } from '../_shared/stripe.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const POS: Record<string, [string, string]> = { steer: ['Steer', 'Direction'], drive: ['Drive', 'Motrice'], trailer: ['Trailer', 'Remorque'] };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const { job_id } = await req.json().catch(() => ({}));
  if (typeof job_id !== 'string') return json({ error: 'job_id required' }, 400);

  // Act as the caller so row-level security and send_invoice()'s checks apply to them, not to a service role.
  const url = Deno.env.get('SUPABASE_URL')!;
  const db = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: invoiceNo, error: sendErr } = await db.rpc('send_invoice', { p_job: job_id });
  if (sendErr) return json({ error: sendErr.message }, 400);

  const { data: job } = await db.from('jobs').select('*, job_lines(*), torque_records(*)').eq('id', job_id).single();
  const { data: company } = await db.from('companies').select('*').eq('id', job.company_id).single();
  const { data: fleet } = await db.from('fleets').select('*').eq('id', job.fleet_id).single();
  const lang: 'en' | 'fr' = company.default_lang === 'fr' ? 'fr' : 'en';
  type L = { description: string; qty: number; unit_price_cents: number; taxable: boolean; sort: number };
  const lines = ((job.job_lines ?? []) as L[]).sort((a, b) => a.sort - b.sort);
  const amt = (l: L) => Math.round(Number(l.qty) * l.unit_price_cents);
  const subtotal = lines.reduce((a, l) => a + amt(l), 0);
  const taxes = computeTax(lines.filter(l => l.taxable).reduce((a, l) => a + amt(l), 0), job.province as Province, company.tax_rates ?? DEFAULT_TAX);
  const total = subtotal + taxes.reduce((a, t) => a + t.amountCents, 0);

  // Card payment link on the shop's own Stripe account (only if connected and able to take charges).
  let payUrl: string | undefined;
  if (company.stripe_account_id && company.stripe_charges_enabled && total > 0 && Deno.env.get('STRIPE_SECRET_KEY')) {
    try {
      const acct = company.stripe_account_id;
      const price = await stripe<{ id: string }>('prices', { currency: 'cad', unit_amount: total, product_data: { name: `${lang === 'fr' ? 'Facture' : 'Invoice'} ${invoiceNo} · ${company.name}` } }, { account: acct, idempotencyKey: `price-${job.id}-${total}` });
      const link = await stripe<{ url: string }>('payment_links', {
        line_items: [{ price: price.id, quantity: 1 }],
        metadata: { job_id: job.id, company_id: company.id, invoice_no: invoiceNo },
        payment_intent_data: { metadata: { job_id: job.id, company_id: company.id, invoice_no: invoiceNo } },
        restrictions: { completed_sessions: { limit: 1 } },
      }, { account: acct, idempotencyKey: `link-${job.id}-${total}` });
      payUrl = link.url;
      const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
      await admin.rpc('server_set_pay_url', { p_job: job.id, p_url: payUrl });
    } catch (e) { console.error('payment link failed', e); }   // the invoice still goes out without a link
  }

  const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long' }) : undefined);
  type TQ = { axle: string; axle_no?: number; side: string; pos?: string; value_ft_lb: number; tech_name?: string; retorque_due_km?: number; retorque_confirmed_at?: string };
  const doc: InvoiceDoc = {
    lang, company: { name: company.name, address: company.address, phone: company.phone, email: company.email, gst: company.gst_number, qst: company.qst_number },
    invoiceNo, date: day(job.approved_at ?? job.created_at)!, due: day(job.due_at), jobNo: job.number,
    billTo: { name: fleet?.name ?? '—', email: fleet?.ap_email }, unit: job.unit, po: job.po, location: job.location, tech: job.tech_name,
    lines: lines.map(l => ({ description: l.description, qty: Number(l.qty), unitCents: l.unit_price_cents, amountCents: amt(l) })),
    subtotalCents: subtotal, taxes: taxes.map(t => ({ label: t.label, amountCents: t.amountCents })), totalCents: total,
    tireChanges: (job.tire_changes ?? []).map((c: { posKey: string; offDot?: string; onDot?: string; reason?: string }) => ({ position: c.posKey, off: c.offDot, on: c.onDot, reason: c.reason?.replace(/_/g, ' ') })),
    torque: ((job.torque_records ?? []) as TQ[]).map(r => ({ position: `${POS[r.axle]?.[lang === 'fr' ? 1 : 0] ?? r.axle} ${r.side === 'left' ? (lang === 'fr' ? 'gauche' : 'left') : (lang === 'fr' ? 'droite' : 'right')}${r.pos ? ` ${r.pos}` : ''}`, ftLb: r.value_ft_lb, tech: r.tech_name, retorque: r.retorque_confirmed_at ? (lang === 'fr' ? 'confirmé' : 'confirmed') : r.retorque_due_km ? `${r.retorque_due_km} km` : undefined })),
    signedBy: job.signature?.name, payUrl,
  };
  const pdf = await buildInvoicePdf(doc, pdfLib);

  const key = Deno.env.get('RESEND_API_KEY'); const from = Deno.env.get('INVOICE_FROM');
  if (!key || !from || !fleet?.ap_email) return json({ invoice_no: invoiceNo, pay_url: payUrl ?? null, emailed: false, reason: !fleet?.ap_email ? 'fleet has no AP email' : 'email not configured' });

  const fr = lang === 'fr';
  const html = `<div style="font:14px/1.5 Arial,sans-serif;color:#1d2433;max-width:640px">
    <h2 style="margin:0">${esc(company.name)} · ${fr ? 'Facture' : 'Invoice'} ${esc(invoiceNo)}</h2>
    <p>${fr ? 'Unité' : 'Unit'} <b>${esc(job.unit)}</b> · PO <b>${esc(job.po ?? '—')}</b> · ${esc(job.location ?? '')}</p>
    <p style="font-size:18px">${fr ? 'Total' : 'Total'}: <b>${esc(money(total, lang))}</b>${job.due_at ? ` · ${fr ? 'Échéance' : 'Due'} ${esc(day(job.due_at))}` : ''}</p>
    ${payUrl ? `<p><a href="${esc(payUrl)}" style="display:inline-block;background:#d3982a;color:#111;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${fr ? 'Payer par carte' : 'Pay by card'}</a></p>` : ''}
    <p>${fr ? 'La facture PDF est jointe (lignes, taxes, registre de couple, changements de pneus).' : 'The PDF invoice is attached (lines, taxes, torque record, tire changes).'}</p>
    <p style="color:#667085;font-size:12px">${esc(company.name)} · ${esc(company.phone ?? '')}${company.gst_number ? ` · ${fr ? 'TPS/TVH' : 'GST/HST'} ${esc(company.gst_number)}` : ''}</p></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `invoice-${job.id}` },
    body: JSON.stringify({ from, to: [fleet.ap_email], bcc: company.email ? [company.email] : [], subject: `${fr ? 'Facture' : 'Invoice'} ${invoiceNo} · ${company.name} · ${fr ? 'Unité' : 'Unit'} ${job.unit ?? ''} · PO ${job.po ?? ''}`, html,
      attachments: [{ filename: `${invoiceNo}.pdf`, content: b64(pdf) }] }),
  });
  return json({ invoice_no: invoiceNo, pay_url: payUrl ?? null, emailed: r.ok, to: fleet.ap_email, office_copy: company.email ?? null }, r.ok ? 200 : 502);
});
