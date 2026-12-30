// qbo-sync: pushes sent invoices (and their payments) to the shop's QuickBooks Online company.
//   POST { from?, to? } with an owner/office JWT. Default period: last 60 days.
// Idempotent: every customer, invoice and payment pushed is remembered in qbo_links, so re-running never duplicates.
// Lines go to one "TreadFleet services" item (created if missing) with the line's own description, qty and rate,
// and the province's sales-tax code (HST ON, GST/QST QC, GST/PST BC, GST, Exempt).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { client, ql, tokenRequest } from '../_shared/qbo.ts';
import { DEFAULT_TAX, type Province } from '../_shared/tax.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const d2 = (c: number) => Math.round(c) / 100;
const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : undefined);

function taxCodeName(p: Province): string {
  const codes = DEFAULT_TAX[p].map(c => c.code);
  if (codes.includes('HST')) return `HST ${p}`;
  if (codes.includes('QST')) return 'GST/QST QC';
  if (codes.includes('PST')) return `GST/PST ${p}`;
  return 'GST';
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const body = await req.json().catch(() => ({}));
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await caller.auth.getUser();
  if (!u.user) return json({ error: 'sign in first' }, 401);
  const { data: mem } = await caller.from('members').select('company_id, role').eq('user_id', u.user.id).in('role', ['owner', 'office']).limit(1).maybeSingle();
  if (!mem) return json({ error: 'only the owner or office can sync' }, 403);
  const { data: status } = await caller.rpc('qbo_status', { p_company: mem.company_id });   // also enforces authenticator (aal2)
  if (!status?.length) return json({ error: 'not allowed (owners and office need their authenticator code)' }, 403);
  const cid = mem.company_id as string;
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data: conn } = await db.from('qbo_connections').select('*').eq('company_id', cid).maybeSingle();
  if (!conn) return json({ error: 'QuickBooks is not connected' }, 400);
  let token = conn.access_token as string;
  try {
    if (Date.parse(conn.access_expires_at) < Date.now() + 120_000) {
      const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: conn.refresh_token });
      token = t.access_token;
      await db.from('qbo_connections').update({ access_token: t.access_token, refresh_token: t.refresh_token, access_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString() }).eq('company_id', cid);
    }
  } catch (e) { return json({ error: `QuickBooks sign-in expired, reconnect it in Settings (${e instanceof Error ? e.message : e})` }, 400); }

  const qb = client(conn.realm_id, token);
  const { data: linkRows } = await db.from('qbo_links').select('kind, local_id, qbo_id').eq('company_id', cid);
  const links = new Map((linkRows ?? []).map(l => [`${l.kind}:${l.local_id}`, l.qbo_id as string]));
  const remember = async (kind: string, local: string, id: string) => { links.set(`${kind}:${local}`, id); await db.from('qbo_links').upsert({ company_id: cid, kind, local_id: local, qbo_id: id }); };

  const from = body.from ?? new Date(Date.now() - 60 * 864e5).toISOString();
  const to = body.to ?? new Date(Date.now() + 864e5).toISOString();
  const { data: jobs } = await db.from('jobs').select('id, invoice_no, fleet_id, unit, po, location, province, sent_at, approved_at, due_at, job_lines(description, qty, unit_price_cents, taxable, sort)')
    .eq('company_id', cid).not('invoice_no', 'is', null).not('sent_at', 'is', null).gte('sent_at', from).lt('sent_at', to).order('sent_at');
  const { data: fleets } = await db.from('fleets').select('id, name, ap_email, phone').eq('company_id', cid);
  const result = { invoices: 0, payments: 0, customers: 0, skipped: 0, errors: [] as string[] };

  async function itemId(): Promise<string> {
    const k = links.get('item:services'); if (k) return k;
    const found = (await qb.query<{ Id: string }>(`select Id from Item where Name = ${ql('TreadFleet services')}`)).Item?.[0];
    if (found) { await remember('item', 'services', found.Id); return found.Id; }
    const acct = (await qb.query<{ Id: string }>("select Id from Account where AccountType = 'Income' maxresults 1")).Account?.[0];
    if (!acct) throw new Error('QuickBooks has no income account');
    const made = await qb.call<{ Item: { Id: string } }>('item', { Name: 'TreadFleet services', Type: 'Service', IncomeAccountRef: { value: acct.Id } });
    await remember('item', 'services', made.Item.Id); return made.Item.Id;
  }
  async function taxId(name: string): Promise<string | undefined> {
    const k = links.get(`taxcode:${name}`); if (k) return k;
    const t = (await qb.query<{ Id: string }>(`select Id from TaxCode where Name = ${ql(name)}`)).TaxCode?.[0];
    if (t) await remember('taxcode', name, t.Id);
    return t?.Id;
  }
  async function customerId(fleetId: string): Promise<string> {
    const k = links.get(`customer:${fleetId}`); if (k) return k;
    const f = (fleets ?? []).find(x => x.id === fleetId);
    if (!f) throw new Error('invoice has no fleet');
    const found = (await qb.query<{ Id: string }>(`select Id from Customer where DisplayName = ${ql(f.name)}`)).Customer?.[0];
    const id = found?.Id ?? (await qb.call<{ Customer: { Id: string } }>('customer', { DisplayName: f.name, ...(f.ap_email ? { PrimaryEmailAddr: { Address: f.ap_email } } : {}), ...(f.phone ? { PrimaryPhone: { FreeFormNumber: f.phone } } : {}) })).Customer.Id;
    if (!found) result.customers++;
    await remember('customer', fleetId, id); return id;
  }

  for (const j of jobs ?? []) {
    try {
      if (links.has(`invoice:${j.id}`)) { result.skipped++; continue; }
      const cust = await customerId(j.fleet_id); const item = await itemId();
      const taxed = await taxId(taxCodeName(j.province as Province)); const exempt = await taxId('Exempt');
      type L = { description: string; qty: number; unit_price_cents: number; taxable: boolean; sort: number };
      const lines = ((j.job_lines ?? []) as L[]).sort((a, b) => a.sort - b.sort).map(l => {
        const qty = Number(l.qty); const amount = Math.round(qty * l.unit_price_cents);
        const tc = l.taxable ? taxed : exempt;
        return { DetailType: 'SalesItemLineDetail', Amount: d2(amount), Description: l.description, SalesItemLineDetail: { ItemRef: { value: item }, Qty: qty, UnitPrice: d2(l.unit_price_cents), ...(tc ? { TaxCodeRef: { value: tc } } : {}) } };
      });
      const memo = [j.unit && `Unit ${j.unit}`, j.po && `PO ${j.po}`, j.location].filter(Boolean).join(' · ');
      const inv = await qb.call<{ Invoice: { Id: string } }>('invoice', { CustomerRef: { value: cust }, DocNumber: j.invoice_no, TxnDate: day(j.sent_at ?? j.approved_at), DueDate: day(j.due_at), Line: lines, PrivateNote: memo, CustomerMemo: { value: memo }, GlobalTaxCalculation: 'TaxExcluded' });
      await remember('invoice', j.id, inv.Invoice.Id); result.invoices++;
    } catch (e) { result.errors.push(`${j.invoice_no}: ${e instanceof Error ? e.message : e}`); }
  }

  // payments on any pushed invoice
  const pushed = [...links.entries()].filter(([k]) => k.startsWith('invoice:')).map(([k, v]) => [k.slice(8), v] as const);
  if (pushed.length) {
    const { data: pays } = await db.from('payments').select('id, job_id, at, amount_cents, method, ref').eq('company_id', cid).in('job_id', pushed.map(p => p[0]));
    for (const p of pays ?? []) {
      if (links.has(`payment:${p.id}`)) continue;
      try {
        const job = (jobs ?? []).find(x => x.id === p.job_id) ?? (await db.from('jobs').select('fleet_id').eq('id', p.job_id).single()).data;
        const cust = await customerId(job!.fleet_id);
        const pay = await qb.call<{ Payment: { Id: string } }>('payment', { CustomerRef: { value: cust }, TotalAmt: d2(p.amount_cents), TxnDate: day(p.at), PaymentRefNum: (p.ref ?? p.method).slice(0, 21), Line: [{ Amount: d2(p.amount_cents), LinkedTxn: [{ TxnId: links.get(`invoice:${p.job_id}`), TxnType: 'Invoice' }] }] });
        await remember('payment', p.id, pay.Payment.Id); result.payments++;
      } catch (e) { result.errors.push(`payment ${p.ref ?? p.id}: ${e instanceof Error ? e.message : e}`); }
    }
  }
  await db.from('qbo_connections').update({ last_sync_at: new Date().toISOString(), last_sync_result: result }).eq('company_id', cid);
  return json(result);
});
