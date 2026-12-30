// "Job alerts on this phone": subscribes this browser to Web Push and stores the subscription (own row only, RLS).
import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { useT } from '../i18n';
import { HOSTED, sb } from '../backend/supabase';
import { useStore } from '../store';

const KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
const b64 = (s: string) => { const p = (s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(p), c => c.charCodeAt(0)); };
const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function PushAlerts() {
  const { tt } = useT(); const companyId = useStore(s => s.company?.id);
  const [on, setOn] = useState(false); const [msg, setMsg] = useState('');
  useEffect(() => { if (supported()) navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => setOn(!!s)).catch(() => undefined); }, []);
  if (!HOSTED || !KEY || !supported() || !companyId) return null;
  const enable = async () => {
    setMsg('');
    try {
      if (await Notification.requestPermission() !== 'granted') { setMsg(tt('Alerts are blocked in this browser’s settings.', 'Les alertes sont bloquées dans les réglages du navigateur.')); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(KEY) });
      const j = sub.toJSON();
      const { error } = await sb().from('push_subscriptions').upsert({ company_id: companyId, endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, { onConflict: 'endpoint' });
      if (error) throw new Error(error.message);
      setOn(true);
    } catch (x) { setMsg(x instanceof Error ? x.message : String(x)); }
  };
  const disable = async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await sb().from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
    setOn(false);
  };
  return <div className="stack">
    <button className={`btn ${on ? '' : 'primary'}`} onClick={on ? disable : enable}><Bell size={16} />{on ? tt('Turn off job alerts on this phone', 'Désactiver les alertes') : tt('Get job alerts on this phone', 'Recevoir les alertes de travail')}</button>
    {msg && <p className="muted small">{msg}</p>}
  </div>;
}
