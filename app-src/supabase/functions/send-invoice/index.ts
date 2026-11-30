// send-invoice: the technician (or office) sends an invoice from the truck. One call does both deliveries:
//   1. public.send_invoice() numbers it and marks it sent (all safety checks run in the database, as the caller).
//   2. The fleet's accounts-payable inbox gets the invoice email; the office gets a copy (Bcc) so it is on file.
//   The fleet also sees it in its portal straight away, because the portal reads the same row.
//   POST { job_id } with the caller's Supabase JWT.
// Secrets: RESEND_API_KEY, INVOICE_FROM (e.g. "Prairie Tire Service <invoices@yourdomain.ca>").
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const cad = (c: number) => (c / 100).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const { job_id } = await req.json().catch(() => ({}));
  if (typeof job_id !== 'string') return json({ error: 'job_id required' }, 400);

  // Act as the caller so row-level security and send_invoice()'s checks apply to them, not to a service role.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: invoiceNo, error: sendErr } = await db.rpc('send_invoice', { p_job: job_id });
  if (sendErr) return json({ error: sendErr.message }, 400);

  const { data: job } = await db.from('jobs').select('*, job_lines(*), torque_records(*)').eq('id', job_id).single();
  const { data: company } = await db.from('companies').select('*').eq('id', job.company_id).single();
  const { data: fleet } = await db.from('fleets').select('*').eq('id', job.fleet_id).single();
  const lines = (job.job_lines ?? []).sort((a: { sort: number }, b: { sort: number }) => a.sort - b.sort);
  const sub = lines.reduce((a: number, l: { qty: number; unit_price_cents: number }) => a + Math.round(l.qty * l.unit_price_cents), 0);

  const key = Deno.env.get('RESEND_API_KEY'); const from = Deno.env.get('INVOICE_FROM');
  if (!key || !from || !fleet?.ap_email) return json({ invoice_no: invoiceNo, emailed: false, reason: !fleet?.ap_email ? 'fleet has no AP email' : 'email not configured' });

  const html = `<div style="font:14px/1.5 Arial,sans-serif;color:#1d2433;max-width:640px">
    <h2 style="margin:0">${esc(company.name)} · Invoice ${esc(invoiceNo)}</h2>
    <p>Unit <b>${esc(job.unit)}</b> · PO <b>${esc(job.po ?? '—')}</b> · ${esc(job.location ?? '')}</p>
    <table style="width:100%;border-collapse:collapse">${lines.map((l: { description: string; qty: number; unit_price_cents: number }) => `<tr><td style="padding:4px 0;border-bottom:1px solid #eee">${esc(l.description)}</td><td style="text-align:right">${l.qty}</td><td style="text-align:right">${cad(Math.round(l.qty * l.unit_price_cents))}</td></tr>`).join('')}</table>
    <p style="text-align:right">Subtotal before tax: <b>${cad(sub)}</b><br>Taxes and the full invoice, torque record and photos are attached in your portal.</p>
    <p>Torque: ${(job.torque_records ?? []).map((t: { axle: string; side: string; value_ft_lb: number }) => `${esc(t.axle)} ${esc(t.side)} ${t.value_ft_lb} ft-lb`).join(' · ') || '—'}. Re-torque at ${company.retorque_km} km.</p>
    <p style="color:#667085;font-size:12px">${esc(company.name)} · ${esc(company.phone ?? '')} · GST/HST ${esc(company.gst_number ?? '')}</p></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [fleet.ap_email], bcc: company.email ? [company.email] : [], subject: `Invoice ${invoiceNo} · ${company.name} · Unit ${job.unit} · PO ${job.po ?? ''}`, html }),
  });
  return json({ invoice_no: invoiceNo, emailed: r.ok, to: fleet.ap_email, office_copy: company.email ?? null }, r.ok ? 200 : 502);
});
