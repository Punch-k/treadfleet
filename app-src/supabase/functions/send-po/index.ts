// send-po: emails a purchase order PDF to the supplier (office copy in Bcc) and marks it sent.
//   POST { po_id, pdf_base64 } with an owner/office JWT. The recipient is the vendor's email on file (never from the request).
// Secrets: RESEND_API_KEY, INVOICE_FROM.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const { po_id, pdf_base64 } = await req.json().catch(() => ({}));
  if (typeof po_id !== 'string' || typeof pdf_base64 !== 'string' || pdf_base64.length > 4_000_000 || !pdf_base64.startsWith('JVBER')) return json({ error: 'bad request' }, 400);   // %PDF
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  // read as the caller: row-level security limits this to the caller's own company
  const { data: po } = await db.from('purchase_orders').select('id, number, status, company_id, vendor_id').eq('id', po_id).maybeSingle();
  if (!po) return json({ error: 'purchase order not found' }, 404);
  const { data: allowed } = await db.rpc('has_staff_access', { p_company: po.company_id });   // owner/office with authenticator
  if (!allowed) return json({ error: 'only the owner or office can send purchase orders' }, 403);
  const [{ data: v }, { data: co }] = await Promise.all([db.from('vendors').select('name, email').eq('id', po.vendor_id).single(), db.from('companies').select('name, email, phone').eq('id', po.company_id).single()]);
  if (!v?.email) return json({ error: 'add the supplier’s email first' }, 400);
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('INVOICE_FROM');
  if (!key || !from) return json({ error: 'email is not set up (RESEND_API_KEY / INVOICE_FROM)' }, 400);
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `po-${po.id}` },
    body: JSON.stringify({ from, to: [v.email], bcc: co?.email ? [co.email] : [], reply_to: co?.email ?? undefined, subject: `PO-${po.number} · ${co?.name ?? ''}`,
      html: `<p>${esc(v.name)},</p><p>Please find purchase order <b>PO-${po.number}</b> attached. Reply to confirm price and delivery date.</p><p>${esc(co?.name)} · ${esc(co?.phone ?? '')}</p>`,
      attachments: [{ filename: `PO-${po.number}.pdf`, content: pdf_base64 }] }),
  });
  if (!r.ok) return json({ error: `email failed (${r.status})` }, 502);
  if (po.status === 'draft') await db.from('purchase_orders').update({ status: 'sent' }).eq('id', po.id);
  return json({ sent: true, to: v.email });
});
