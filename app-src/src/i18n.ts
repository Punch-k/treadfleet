// Bilingual text. Every string is written as an English/French pair next to where it is used: tt('Jobs', 'Travaux').
import { useStore } from './store';
import type { Lang } from './domain/types';

export function useT() {
  const lang = useStore(s => s.lang);
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA';
  return {
    lang,
    tt: (en: string, fr: string) => (lang === 'fr' ? fr : en),
    date: (iso?: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => (iso ? new Date(iso).toLocaleDateString(loc, opts) : '—'),
    time: (iso?: string) => (iso ? new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) : '—'),
    ago: (iso?: string) => ago(iso, lang),
  };
}

export function ago(iso: string | undefined, lang: Lang) {
  if (!iso) return '—';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60e3);
  const rtf = new Intl.RelativeTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { numeric: 'auto' });
  if (Math.abs(m) < 60) return rtf.format(-m, 'minute');
  const h = Math.round(m / 60); if (Math.abs(h) < 24) return rtf.format(-h, 'hour');
  return rtf.format(-Math.round(h / 24), 'day');
}

export const STATUS: Record<string, [string, string]> = {
  new: ['New', 'Nouveau'], dispatched: ['Dispatched', 'Assigné'], recorded: ['Recorded', 'Enregistré'], review: ['To review', 'À vérifier'],
  approved: ['Approved', 'Approuvé'], sent: ['Invoiced', 'Facturé'], closed: ['Paid', 'Payé'],
  draft: ['Draft', 'Brouillon'], to_approve: ['To approve', 'À approuver'], overdue: ['Overdue', 'En retard'], paid: ['Paid', 'Payé'],
  road_call: ['Road call', 'Appel de service'], yard_check: ['Yard check', 'Vérification en cour'], shop: ['Shop', 'Atelier'],
  urgent: ['Urgent', 'Urgent'], high: ['High', 'Élevée'], normal: ['Normal', 'Normale'],
  removed: ['Removed', 'Retirée'], at_retreader: ['At retreader', 'Chez le rechapeur'], credited: ['Credited', 'Créditée'], scrapped: ['Scrapped', 'Mise au rebut'],
  available: ['Available', 'Disponible'], on_job: ['On a job', 'Sur un travail'], driving: ['Driving', 'En route'], off: ['Off', 'Absent'],
  portal: ['Fleet portal', 'Portail flotte'], quote: ['Quote', 'Devis'], declined: ['Declined', 'Refusé'], sms: ['SMS', 'Texto'], email: ['Email', 'Courriel'], whatsapp: ['WhatsApp', 'WhatsApp'], voicemail: ['Voicemail', 'Message vocal'], phone: ['Phone', 'Téléphone'],
  steer: ['Steer', 'Directrice'], drive: ['Drive', 'Motrice'], trailer: ['Trailer', 'Remorque'],
  tire: ['Tire', 'Pneu'], labour: ['Labour', "Main-d'œuvre"], service: ['Service', 'Service'], fee: ['Fee', 'Frais'], credit: ['Credit', 'Crédit'],
};
export function useStatus() { const lang = useStore(s => s.lang); return (k: string) => STATUS[k]?.[lang === 'fr' ? 1 : 0] ?? k; }
