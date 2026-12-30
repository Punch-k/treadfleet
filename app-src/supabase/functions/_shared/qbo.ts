// QuickBooks Online helpers for edge functions: OAuth state signing, token refresh, API calls.
// Secrets: QBO_CLIENT_ID, QBO_CLIENT_SECRET, QBO_REDIRECT_URI (this function's callback URL), QBO_ENV ('sandbox' | 'production'),
// QBO_STATE_SECRET (any long random string).
declare const Deno: { env: { get(k: string): string | undefined } };

export const QBO_AUTH = 'https://appcenter.intuit.com/connect/oauth2';
const TOKEN = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';
export const apiBase = () => (Deno.env.get('QBO_ENV') === 'production' ? 'https://quickbooks.api.intuit.com' : 'https://sandbox-quickbooks.api.intuit.com');

const enc = new TextEncoder();
const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret: string, data: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data))));
}

/** state = payload.signature; payload carries company, return URL and expiry so the callback needs no session. */
export async function signState(p: { c: string; r: string }, secret: string, ttlSec = 600, now = Date.now()): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify({ ...p, e: Math.floor(now / 1000) + ttlSec, n: crypto.randomUUID() })));
  return `${body}.${await hmac(secret, body)}`;
}
export async function verifyState(state: string, secret: string, now = Date.now()): Promise<{ c: string; r: string } | null> {
  const [body, sig] = state.split('.');
  if (!body || !sig) return null;
  const want = await hmac(secret, body);
  if (want.length !== sig.length || [...want].reduce((d, ch, i) => d | (ch.charCodeAt(0) ^ sig.charCodeAt(i)), 0) !== 0) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0))));
    if (typeof p.c !== 'string' || typeof p.r !== 'string' || p.e < now / 1000) return null;
    return { c: p.c, r: p.r };
  } catch { return null; }
}

export interface Tokens { access_token: string; refresh_token: string; expires_in: number; x_refresh_token_expires_in?: number }
export async function tokenRequest(params: Record<string, string>): Promise<Tokens> {
  const id = Deno.env.get('QBO_CLIENT_ID'), secret = Deno.env.get('QBO_CLIENT_SECRET');
  if (!id || !secret) throw new Error('QuickBooks is not set up (QBO_CLIENT_ID / QBO_CLIENT_SECRET missing)');
  const r = await fetch(TOKEN, { method: 'POST', headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(params) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description ?? j.error ?? `QuickBooks token error ${r.status}`);
  return j;
}

/** QuickBooks query language string literal (single quotes escaped). */
export const ql = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export function client(realm: string, token: string) {
  const base = `${apiBase()}/v3/company/${realm}`;
  async function call<T>(path: string, body?: unknown): Promise<T> {
    const sep = path.includes('?') ? '&' : '?';
    const r = await fetch(`${base}/${path}${sep}minorversion=75`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.Fault?.Error?.[0]?.Detail ?? j?.Fault?.Error?.[0]?.Message ?? `QuickBooks error ${r.status}`);
    return j as T;
  }
  return {
    call,
    query: async <T>(q: string) => ((await call<{ QueryResponse: Record<string, T[]> }>(`query?query=${encodeURIComponent(q)}`)).QueryResponse ?? {}) as Record<string, T[]>,
  };
}
