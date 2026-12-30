// Crash reporting to our own database (Canada), hosted mode only. Messages and stack traces only: no form data,
// no state, and email addresses / long numbers are masked. Deduplicated and capped on the device and in the database.
import { sb } from './supabase';
import { get } from '../store';

const seen = new Set<string>(); let sent = 0;
export const scrub = (s: string) => s.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '[email]').replace(/\b\d{7,}\b/g, '[number]');

export function report(message: string, stack?: string) {
  const msg = scrub(message || 'Unknown error').slice(0, 500);
  if (seen.has(msg) || sent >= 10 || /ResizeObserver loop|Load failed|NetworkError|Failed to fetch/i.test(msg)) return;
  seen.add(msg); sent++;
  const companyId = get().company?.id;
  void sb().from('client_errors').insert({ company_id: companyId && /^[0-9a-f-]{36}$/.test(companyId) ? companyId : null, message: msg, stack: stack ? scrub(stack).slice(0, 4000) : null,
    route: location.hash.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').slice(0, 200), app_version: String(import.meta.env.VITE_APP_VERSION ?? 'dev').slice(0, 40), user_agent: navigator.userAgent.slice(0, 300) })
    .then(() => undefined, () => undefined);
}

export function installErrorReporting() {
  addEventListener('error', e => report(e.message, e.error?.stack));
  addEventListener('unhandledrejection', e => { const r = e.reason; report(r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : undefined); });
}
