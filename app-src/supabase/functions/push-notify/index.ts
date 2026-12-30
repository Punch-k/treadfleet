// push-notify: tells a technician's phone about a job dispatched to them (Web Push).
//   POST { job_id } with an owner/office JWT. Sends to every phone the assigned tech turned alerts on for.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: or https: contact). Generate keys once with
//   npx web-push generate-vapid-keys   and put the public key in the app as VITE_VAPID_PUBLIC_KEY.
// Uses web-push (MPL-2.0) unmodified.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import webpush from 'npm:web-push@3.6.7';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const { job_id } = await req.json().catch(() => ({}));
  const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY'), subject = Deno.env.get('VAPID_SUBJECT');
  if (!pub || !priv || !subject) return json({ sent: 0, reason: 'push not set up' });
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: job } = await caller.from('jobs').select('id, number, unit, location, company_id, tech_user_id').eq('id', job_id).maybeSingle();
  if (!job) return json({ error: 'job not found' }, 404);
  const { data: ok } = await caller.rpc('has_staff_access', { p_company: job.company_id });
  if (!ok) return json({ error: 'not allowed' }, 403);
  if (!job.tech_user_id) return json({ sent: 0, reason: 'no technician account on this job' });
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('company_id', job.company_id).eq('user_id', job.tech_user_id);
  webpush.setVapidDetails(subject, pub, priv);
  const payload = JSON.stringify({ title: `New job #${job.number}`, body: [job.unit && `Unit ${job.unit}`, job.location].filter(Boolean).join(' · ') || 'Open TreadFleet', url: `./#/jobs/${job.id}` });
  let sent = 0;
  for (const s of subs ?? []) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 }); sent++; }
    catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id); }
  }
  return json({ sent });
});
