// sms-inbound: Twilio posts every text sent to a shop's number here. Verified by Twilio's signature, then filed in
// that shop's Inbox (matched to a fleet by the sender's phone when possible) and logged. Replies nothing.
// Secrets: TWILIO_AUTH_TOKEN. Optional TWILIO_WEBHOOK_URL if the public URL differs from SUPABASE_URL/functions/v1/sms-inbound.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { e164, validTwilioRequest } from '../_shared/twilio.ts';

const twiml = () => new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { headers: { 'Content-Type': 'text/xml' } });
const digits = (s?: string | null) => String(s ?? '').replace(/\D/g, '').slice(-10);

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  const params = Object.fromEntries(new URLSearchParams(await req.text())) as Record<string, string>;
  const hookUrl = Deno.env.get('TWILIO_WEBHOOK_URL') ?? `${Deno.env.get('SUPABASE_URL')}/functions/v1/sms-inbound`;
  if (!(await validTwilioRequest(Deno.env.get('TWILIO_AUTH_TOKEN') ?? '', hookUrl, params, req.headers.get('X-Twilio-Signature')))) return new Response('bad signature', { status: 403 });
  const to = e164(params.To), from = e164(params.From) ?? params.From ?? 'unknown';
  const body = String(params.Body ?? '').slice(0, 1600);
  if (!to || !body.trim()) return twiml();
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: co } = await db.from('companies').select('id').eq('sms_number', to).maybeSingle();
  if (!co) return twiml();
  if (params.MessageSid) { const { data: dup } = await db.from('sms_messages').select('id').eq('twilio_sid', params.MessageSid).maybeSingle(); if (dup) return twiml(); }   // Twilio retry
  const d = digits(from);
  const [{ data: fleets }, { data: drivers }] = await Promise.all([
    db.from('fleets').select('id, phone').eq('company_id', co.id),
    db.from('drivers').select('fleet_id, phone').eq('company_id', co.id),
  ]);
  const fleetId = (fleets ?? []).find(f => d && digits(f.phone) === d)?.id ?? (drivers ?? []).find(x => d && digits(x.phone) === d)?.fleet_id ?? null;
  await db.from('sms_messages').insert({ company_id: co.id, direction: 'in', peer: from, body, kind: 'inbound', twilio_sid: params.MessageSid ?? null, status: 'received' });
  if (!/^\s*(stop|arret|arrêt|unsubscribe|start|help|aide)\s*$/i.test(body)) {
    await db.from('service_requests').insert({ company_id: co.id, fleet_id: fleetId, channel: 'sms', sender: from, body, status: 'new' });
  }
  return twiml();
});
