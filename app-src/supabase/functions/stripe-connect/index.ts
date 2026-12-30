// stripe-connect: the shop owner connects (or finishes connecting) their own Stripe account so fleets can pay by card.
//   POST { action: 'start', return_url }  -> { url }  (Stripe-hosted onboarding)
//   POST { action: 'status' }             -> { connected, charges_enabled }
// Only the owner may do this (checked as the caller). Secrets: STRIPE_SECRET_KEY. Money goes straight to the shop's account.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { stripe } from '../_shared/stripe.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const ALLOWED = (Deno.env.get('APP_ORIGINS') ?? 'http://localhost:3000,https://punch-k.github.io').split(',');

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const { action, return_url } = await req.json().catch(() => ({}));
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await caller.auth.getUser();
  if (!u.user) return json({ error: 'sign in first' }, 401);
  const { data: m } = await caller.from('members').select('company_id, role').eq('user_id', u.user.id).eq('role', 'owner').maybeSingle();
  if (!m) return json({ error: 'only the owner can connect payments' }, 403);
  const { data: co } = await caller.from('companies').select('id, name, email, stripe_account_id').eq('id', m.company_id).single();
  if (!co) return json({ error: 'company not found (owners need their authenticator code)' }, 403);
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  try {
    if (action === 'status') {
      if (!co.stripe_account_id) return json({ connected: false, charges_enabled: false });
      const acct = await stripe<{ charges_enabled: boolean }>(`accounts/${co.stripe_account_id}`);
      await admin.from('companies').update({ stripe_charges_enabled: acct.charges_enabled }).eq('id', co.id);
      return json({ connected: true, charges_enabled: acct.charges_enabled });
    }
    if (action === 'start') {
      let back: URL; try { back = new URL(return_url); } catch { return json({ error: 'bad return_url' }, 400); }
      if (!ALLOWED.includes(back.origin)) return json({ error: 'return_url not allowed' }, 400);
      let acct = co.stripe_account_id as string | null;
      if (!acct) {
        const a = await stripe<{ id: string }>('accounts', { type: 'standard', country: 'CA', email: co.email ?? undefined, business_profile: { name: co.name }, metadata: { company_id: co.id } }, { idempotencyKey: `acct-${co.id}` });
        acct = a.id;
        await admin.from('companies').update({ stripe_account_id: acct }).eq('id', co.id);
      }
      back.searchParams.set('stripe', 'return');
      const link = await stripe<{ url: string }>('account_links', { account: acct, type: 'account_onboarding', refresh_url: back.toString(), return_url: back.toString() });
      return json({ url: link.url });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 400); }
});
