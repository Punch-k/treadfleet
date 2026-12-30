// qbo-connect: connects a shop's QuickBooks Online company (OAuth 2).
//   POST { action: 'start', return_url } (owner JWT) -> { url } to Intuit's consent screen
//   GET  ?code&state&realmId (Intuit redirect)       -> stores tokens, redirects back to the app (?qbo=connected|error)
// The callback carries no user session; the signed, expiring state proves which company started it.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { QBO_AUTH, signState, tokenRequest, verifyState } from '../_shared/qbo.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const ALLOWED = (Deno.env.get('APP_ORIGINS') ?? 'http://localhost:3000,https://punch-k.github.io').split(',');
const env = (k: string) => { const v = Deno.env.get(k); if (!v) throw new Error(`QuickBooks is not set up (${k} missing)`); return v; };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  try {
    if (req.method === 'GET') {
      const q = new URL(req.url).searchParams;
      const st = await verifyState(q.get('state') ?? '', env('QBO_STATE_SECRET'));
      if (!st) return new Response('This QuickBooks link has expired. Start again from TreadFleet Settings.', { status: 400 });
      const back = new URL(st.r);
      if (!ALLOWED.includes(back.origin)) return new Response('bad return address', { status: 400 });
      const code = q.get('code'), realm = q.get('realmId');
      if (!code || !realm) { back.searchParams.set('qbo', 'error'); return Response.redirect(back.toString(), 302); }
      const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: env('QBO_REDIRECT_URI') });
      const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
      const now = Date.now();
      const { error } = await admin.from('qbo_connections').upsert({ company_id: st.c, realm_id: realm, access_token: t.access_token, refresh_token: t.refresh_token,
        access_expires_at: new Date(now + t.expires_in * 1000).toISOString(), refresh_expires_at: t.x_refresh_token_expires_in ? new Date(now + t.x_refresh_token_expires_in * 1000).toISOString() : null, connected_at: new Date(now).toISOString() });
      back.searchParams.set('qbo', error ? 'error' : 'connected');
      return Response.redirect(back.toString(), 302);
    }
    const auth = req.headers.get('Authorization');
    if (!auth) return json({ error: 'sign in first' }, 401);
    const { action, return_url } = await req.json().catch(() => ({}));
    if (action !== 'start') return json({ error: 'unknown action' }, 400);
    let back: URL; try { back = new URL(return_url); } catch { return json({ error: 'bad return_url' }, 400); }
    if (!ALLOWED.includes(back.origin)) return json({ error: 'return_url not allowed' }, 400);
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await caller.auth.getUser();
    if (!u.user) return json({ error: 'sign in first' }, 401);
    const { data: m } = await caller.from('members').select('company_id').eq('user_id', u.user.id).eq('role', 'owner').maybeSingle();
    if (!m) return json({ error: 'only the owner can connect QuickBooks' }, 403);
    const state = await signState({ c: m.company_id, r: back.toString() }, env('QBO_STATE_SECRET'));
    const p = new URLSearchParams({ client_id: env('QBO_CLIENT_ID'), response_type: 'code', scope: 'com.intuit.quickbooks.accounting', redirect_uri: env('QBO_REDIRECT_URI'), state });
    return json({ url: `${QBO_AUTH}?${p}` });
  } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 400); }
});
