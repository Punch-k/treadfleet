// stripe-webhook: Stripe tells us a fleet paid. Records the payment once (unique Stripe reference) and keeps
// each shop's "can take cards" flag current. Configure in Stripe as a Connect webhook for:
//   payment_intent.succeeded, account.updated
// Secrets: STRIPE_WEBHOOK_SECRET (whsec_...). No user JWT: authenticity comes from the Stripe signature.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { verifyStripeSignature } from '../_shared/stripe.ts';

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  const body = await req.text();
  const ok = await verifyStripeSignature(body, req.headers.get('Stripe-Signature'), Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '');
  if (!ok) return new Response('bad signature', { status: 400 });
  const ev = JSON.parse(body);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  if (ev.type === 'account.updated') {
    const a = ev.data.object;
    await db.from('companies').update({ stripe_charges_enabled: !!a.charges_enabled }).eq('stripe_account_id', a.id);
  }
  if (ev.type === 'payment_intent.succeeded') {
    const pi = ev.data.object; const md = pi.metadata ?? {};
    if (md.job_id && md.company_id) {
      // the job must belong to the company whose Stripe account took the money
      const { data: co } = await db.from('companies').select('id').eq('id', md.company_id).eq('stripe_account_id', ev.account ?? '').maybeSingle();
      if (co) {
        const { error } = await db.rpc('server_record_card_payment', { p_company: co.id, p_job: md.job_id, p_amount: pi.amount_received, p_ref: pi.id });
        if (error) return new Response(error.message, { status: 500 });   // Stripe retries later
      }
    }
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
});
