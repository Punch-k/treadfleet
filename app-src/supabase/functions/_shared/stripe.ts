// Minimal Stripe REST client for edge functions (no SDK): form-encoded requests + webhook signature check.
// Secret: STRIPE_SECRET_KEY (platform key). Connected-account calls pass the shop's acct_ id.

const API = 'https://api.stripe.com/v1/';
// typed loosely so the same file type-checks in the app's test build (Node) and runs in Deno
declare const Deno: { env: { get(k: string): string | undefined } };

/** Flattens { a: { b: 1 }, c: [x] } into Stripe's a[b]=1&c[0]=x form encoding. */
export function form(obj: Record<string, unknown>, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' && x !== null ? form(x as Record<string, unknown>, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x))));
    else if (typeof v === 'object') form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe<T = Record<string, unknown>>(path: string, params?: Record<string, unknown>, opts: { account?: string; method?: string; idempotencyKey?: string } = {}): Promise<T> {
  const key = Deno.env.get('STRIPE_SECRET_KEY');
  if (!key) throw new Error('Stripe is not set up (STRIPE_SECRET_KEY missing)');
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'Stripe-Version': '2024-06-20' };
  if (opts.account) headers['Stripe-Account'] = opts.account;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  const method = opts.method ?? (params ? 'POST' : 'GET');
  let url = API + path; let body: string | undefined;
  if (params && method === 'GET') url += `?${form(params)}`; else if (params) { body = form(params).toString(); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  const r = await fetch(url, { method, headers, body });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message ?? `Stripe error ${r.status}`);
  return j as T;
}

/** Verifies the Stripe-Signature header (v1 HMAC-SHA256 over "t.payload"), rejecting events older than 5 minutes. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300, now = Date.now() / 1000): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map(p => p.split('=') as [string, string]).filter(p => p.length === 2).map(([k, v]) => [k, v]));
  const sigs = header.split(',').filter(p => p.startsWith('v1=')).map(p => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(now - t) > toleranceSec) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = [...mac].map(b => b.toString(16).padStart(2, '0')).join('');
  return sigs.some(s => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}
