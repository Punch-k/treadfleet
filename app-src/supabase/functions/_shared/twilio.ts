// Twilio helpers: phone normalisation, request signature check, message templates, REST calls.
// Secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN.
declare const Deno: { env: { get(k: string): string | undefined } };

/** North American numbers to E.164 (+1XXXXXXXXXX); anything else -> null. */
export function e164(raw: string | null | undefined): string | null {
  const d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  return null;
}

/** X-Twilio-Signature: base64(HMAC-SHA1(authToken, url + each POST param name+value, sorted by name)). */
export async function twilioSignature(authToken: string, url: string, params: Record<string, string>): Promise<string> {
  const data = url + Object.keys(params).sort().map(k => k + params[k]).join('');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(authToken), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  return btoa(String.fromCharCode(...mac));
}
export async function validTwilioRequest(authToken: string, url: string, params: Record<string, string>, header: string | null): Promise<boolean> {
  if (!header) return false;
  const want = await twilioSignature(authToken, url, params);
  return want.length === header.length && [...want].reduce((d, c, i) => d | (c.charCodeAt(0) ^ header.charCodeAt(i)), 0) === 0;
}

export type SmsKind = 'dispatch' | 'on_the_way' | 'done' | 'retorque';
export interface SmsJob { number: number; unit?: string | null; location?: string | null; po?: string | null; lat?: number | null; lng?: number | null; tech_name?: string | null }
/** Short, plain texts (one SMS segment where possible). */
export function smsText(kind: SmsKind, lang: 'en' | 'fr', shop: string, j: SmsJob, retorqueKm = 80): string {
  const unit = j.unit ? (lang === 'fr' ? `unité ${j.unit}` : `unit ${j.unit}`) : '';
  const map = j.lat != null && j.lng != null ? ` https://maps.google.com/?q=${j.lat},${j.lng}` : '';
  const fr = lang === 'fr';
  switch (kind) {
    case 'dispatch': return fr ? `${shop}: nouveau travail #${j.number} ${unit}${j.location ? ` à ${j.location}` : ''}${j.po ? ` BC ${j.po}` : ''}.${map}` : `${shop}: new job #${j.number} ${unit}${j.location ? ` at ${j.location}` : ''}${j.po ? ` PO ${j.po}` : ''}.${map}`;
    case 'on_the_way': return fr ? `${shop}: ${j.tech_name ?? 'notre technicien'} est en route pour ${unit || `le travail #${j.number}`}.` : `${shop}: ${j.tech_name ?? 'our technician'} is on the way to ${unit || `job #${j.number}`}.`;
    case 'done': return fr ? `${shop}: travail terminé sur ${unit || `#${j.number}`}. Resserrage des écrous requis à ${retorqueKm} km.` : `${shop}: work complete on ${unit || `#${j.number}`}. Wheel nuts must be re-torqued at ${retorqueKm} km.`;
    case 'retorque': return fr ? `${shop}: rappel, resserrez les écrous de ${unit || `#${j.number}`} (${retorqueKm} km après le service). Répondez si vous avez besoin de nous.` : `${shop}: reminder to re-torque wheel nuts on ${unit || `#${j.number}`} (${retorqueKm} km after service). Reply if you need us.`;
  }
}

export async function twilio<T = Record<string, unknown>>(path: string, params?: Record<string, string>, method?: string): Promise<T> {
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID'), token = Deno.env.get('TWILIO_AUTH_TOKEN');
  if (!sid || !token) throw new Error('Text messages are not set up (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN missing)');
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/${path}`, { method: method ?? (params ? 'POST' : 'GET'), headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: params ? new URLSearchParams(params) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.message ?? `Twilio error ${r.status}`);
  return j as T;
}
