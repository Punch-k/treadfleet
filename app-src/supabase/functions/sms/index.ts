// sms: the shop's text messages (Twilio).
//   POST { action: 'status' }                          -> { number }
//   POST { action: 'claim_number', number }  (owner)   -> links a number from the TreadFleet Twilio account to this shop
//                                                         and points its incoming texts at sms-inbound
//   POST { action: 'send', job_id, to: 'tech'|'fleet', kind: 'dispatch'|'on_the_way'|'done'|'retorque' }
//        office/owner: any; technician: only 'on_the_way' / 'done' to the fleet, on their own job.
// Secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { e164, smsText, twilio, type SmsKind } from '../_shared/twilio.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const KINDS: SmsKind[] = ['dispatch', 'on_the_way', 'done', 'retorque'];

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'sign in first' }, 401);
  const body = await req.json().catch(() => ({}));
  const url = Deno.env.get('SUPABASE_URL')!;
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await caller.auth.getUser();
  if (!u.user) return json({ error: 'sign in first' }, 401);
  const { data: m } = await caller.from('members').select('company_id, role').eq('user_id', u.user.id).limit(1).maybeSingle();
  if (!m) return json({ error: 'not part of a company' }, 403);
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: co } = await admin.from('companies').select('id, name, sms_number, default_lang, retorque_km').eq('id', m.company_id).single();
  const staff = m.role === 'owner' || m.role === 'office';

  try {
    if (body.action === 'status') return json({ number: staff ? co?.sms_number ?? null : undefined });

    if (body.action === 'claim_number') {
      if (m.role !== 'owner') return json({ error: 'only the owner can set up the text number' }, 403);
      const { data: ok } = await caller.rpc('has_staff_access', { p_company: m.company_id, p_owner_only: true });   // owner with authenticator
      if (!ok) return json({ error: 'enter your authenticator code first' }, 403);
      const num = e164(body.number);
      if (!num) return json({ error: 'enter a Canadian or US number, e.g. 403-555-0100' }, 400);
      const found = await twilio<{ incoming_phone_numbers: Array<{ sid: string }> }>(`IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(num)}`);
      const sid = found.incoming_phone_numbers?.[0]?.sid;
      if (!sid) return json({ error: 'that number is not in the TreadFleet text account yet' }, 400);
      const { error } = await admin.from('companies').update({ sms_number: num }).eq('id', m.company_id);
      if (error) return json({ error: /unique|duplicate/i.test(error.message) ? 'that number belongs to another shop' : error.message }, 400);
      await twilio(`IncomingPhoneNumbers/${sid}.json`, { SmsUrl: `${url}/functions/v1/sms-inbound`, SmsMethod: 'POST' });
      return json({ number: num });
    }

    if (body.action === 'send') {
      const kind = body.kind as SmsKind;
      if (!KINDS.includes(kind) || (body.to !== 'tech' && body.to !== 'fleet')) return json({ error: 'bad request' }, 400);
      if (!co?.sms_number) return json({ error: 'set up the shop text number in Settings first' }, 400);
      // read the job as the caller, so row-level security decides whether they may see it
      const { data: job } = await caller.from('jobs').select('id, number, unit, location, po, lat, lng, tech_name, tech_user_id, fleet_id').eq('id', body.job_id).maybeSingle();
      if (!job) return json({ error: 'job not found' }, 404);
      if (!staff && !(m.role === 'tech' && job.tech_user_id === u.user.id && body.to === 'fleet' && (kind === 'on_the_way' || kind === 'done'))) return json({ error: 'not allowed' }, 403);
      let to: string | null = null;
      if (body.to === 'tech') {
        const q = admin.from('technicians').select('phone').eq('company_id', m.company_id);
        const { data: t } = await (job.tech_user_id ? q.eq('user_id', job.tech_user_id) : q.eq('name', job.tech_name ?? '')).limit(1).maybeSingle();
        to = e164(t?.phone);
      } else {
        const { data: f } = await admin.from('fleets').select('phone').eq('id', job.fleet_id).maybeSingle();
        to = e164(f?.phone);
      }
      if (!to) return json({ error: body.to === 'tech' ? 'this technician has no mobile number' : 'this fleet has no phone number' }, 400);
      // CASL: someone who texted STOP gets nothing more until they text START
      const { data: kw } = await admin.from('sms_messages').select('body').eq('company_id', m.company_id).eq('peer', to).eq('direction', 'in')
        .or('body.ilike.stop,body.ilike.arret,body.ilike.arrêt,body.ilike.unsubscribe,body.ilike.start').order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (kw && !/^\s*start\s*$/i.test(kw.body)) return json({ error: 'this number replied STOP; they must text START before you can text them again' }, 400);
      const text = smsText(kind, co.default_lang === 'fr' ? 'fr' : 'en', co.name, job, co.retorque_km);
      const msg = await twilio<{ sid: string; status: string }>('Messages.json', { From: co.sms_number, To: to, Body: text });
      await admin.from('sms_messages').insert({ company_id: m.company_id, direction: 'out', peer: to, body: text, job_id: job.id, kind, twilio_sid: msg.sid, status: msg.status, created_by: u.user.id });
      return json({ sent: true, to: `…${to.slice(-4)}` });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 400); }
});
