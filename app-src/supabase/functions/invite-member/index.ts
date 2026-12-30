// invite-member: emails a sign-in link for an invitation the caller just created with public.create_invite().
//   POST { invite_id, redirect_to } with the caller's Supabase JWT.
// The invite is read AS THE CALLER, so only owner/office of that company can trigger an email for it.
// New emails get Supabase's invite email; people who already have an account get a magic link. Both land on
// redirect_to?invite=<id>, where the app calls accept_invite(). SUPABASE_SERVICE_ROLE_KEY is provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const ALLOWED = (Deno.env.get('APP_ORIGINS') ?? 'http://localhost:3000,https://punch-k.github.io').split(',');

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const { invite_id, redirect_to } = await req.json().catch(() => ({}));
  if (typeof invite_id !== 'string' || typeof redirect_to !== 'string') return json({ error: 'invite_id and redirect_to required' }, 400);
  let target: URL;
  try { target = new URL(redirect_to); } catch { return json({ error: 'bad redirect' }, 400); }
  if (!ALLOWED.includes(target.origin)) return json({ error: 'redirect not allowed' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: inv, error } = await asCaller.from('invitations').select('id, email, company_id, accepted_at, revoked_at, expires_at').eq('id', invite_id).single();
  if (error || !inv) return json({ error: 'invite not found' }, 404);
  const { data: staff } = await asCaller.rpc('company_members', { p_company: inv.company_id });
  if (!staff?.length) return json({ error: 'not allowed' }, 403);   // only owner/office get rows back
  if (inv.accepted_at || inv.revoked_at || new Date(inv.expires_at) < new Date()) return json({ error: 'invite is no longer open' }, 400);

  target.searchParams.set('invite', inv.id);
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { error: invErr } = await admin.auth.admin.inviteUserByEmail(inv.email, { redirectTo: target.toString() });
  if (!invErr) return json({ sent: true, kind: 'invite' });
  // Existing account: send a magic link instead.
  const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
  const { error: otpErr } = await anon.auth.signInWithOtp({ email: inv.email, options: { emailRedirectTo: target.toString(), shouldCreateUser: false } });
  if (otpErr) return json({ error: otpErr.message }, 400);
  return json({ sent: true, kind: 'magic_link' });
});
