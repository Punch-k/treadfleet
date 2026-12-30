import { describe, expect, it } from 'vitest';
(globalThis as unknown as { Deno?: unknown }).Deno ??= { env: { get: () => undefined } };
const { form, verifyStripeSignature } = await import('../../supabase/functions/_shared/stripe');

async function sign(payload: string, secret: string, t: number) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${payload}`)));
  return `t=${t},v1=${[...mac].map(b => b.toString(16).padStart(2, '0')).join('')}`;
}

describe('stripe helpers', () => {
  it('encodes nested params the way Stripe expects', () => {
    expect(form({ line_items: [{ price: 'p_1', quantity: 1 }], payment_intent_data: { metadata: { job_id: 'j' } } }).toString())
      .toBe('line_items%5B0%5D%5Bprice%5D=p_1&line_items%5B0%5D%5Bquantity%5D=1&payment_intent_data%5Bmetadata%5D%5Bjob_id%5D=j');
  });
  it('accepts a correctly signed webhook and rejects tampered, wrong-secret or stale ones', async () => {
    const t = 1_800_000_000, body = '{"id":"evt_1"}';
    const h = await sign(body, 'whsec_test', t);
    expect(await verifyStripeSignature(body, h, 'whsec_test', 300, t + 10)).toBe(true);
    expect(await verifyStripeSignature(body + ' ', h, 'whsec_test', 300, t + 10)).toBe(false);
    expect(await verifyStripeSignature(body, h, 'whsec_other', 300, t + 10)).toBe(false);
    expect(await verifyStripeSignature(body, h, 'whsec_test', 300, t + 1000)).toBe(false);
    expect(await verifyStripeSignature(body, null, 'whsec_test')).toBe(false);
  });
});
