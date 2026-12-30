// Card payments (hosted mode): the owner connects the shop's own Stripe account; fleets then pay invoices by card.
import { useEffect, useState } from 'react';
import { CreditCard, ExternalLink } from 'lucide-react';
import { useStore } from '../store';
import { useT } from '../i18n';
import { Card, Pill } from './kit';
import { sb } from '../backend/supabase';

export function PaymentsCard() {
  const { tt } = useT(); const c = useStore(s => s.company); const role = useStore(s => s.role);
  const [st, setSt] = useState<{ connected: boolean; charges_enabled: boolean } | null>(c ? { connected: !!c.stripeConnected, charges_enabled: !!c.stripeChargesEnabled } : null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function call(action: 'start' | 'status') {
    setErr(''); setBusy(true);
    try {
      const { data, error } = await sb().functions.invoke('stripe-connect', { body: { action, return_url: `${location.origin}${location.pathname}` } });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      if (action === 'start' && data?.url) { location.href = data.url; return; }
      setSt(data);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  useEffect(() => {
    if (new URLSearchParams(location.search).get('stripe') === 'return') { void call('status'); history.replaceState(null, '', location.pathname + location.hash); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card title={tt('Card payments', 'Paiements par carte')}>
      <p className="muted small">{tt('Connect your own Stripe account. Each invoice email then has a "Pay by card" button for the exact total, and payments are recorded automatically. Money goes straight to your bank account; Stripe charges its standard fee.', 'Connectez votre propre compte Stripe. Chaque facture envoyée aura un bouton « Payer par carte » et les paiements seront enregistrés automatiquement. L’argent va directement dans votre compte; Stripe prélève ses frais habituels.')}</p>
      <div className="row">
        {st?.charges_enabled ? <Pill tone="green">{tt('Taking card payments', 'Paiements par carte actifs')}</Pill> : st?.connected ? <Pill tone="amber">{tt('Stripe setup not finished', 'Configuration Stripe à terminer')}</Pill> : <Pill tone="grey">{tt('Not connected', 'Non connecté')}</Pill>}
      </div>
      {err && <div className="banner bad">{err}</div>}
      {role === 'owner' && <div className="row">
        {!st?.charges_enabled && <button className="btn primary" disabled={busy} onClick={() => call('start')}><CreditCard size={16} />{st?.connected ? tt('Finish Stripe setup', 'Terminer la configuration') : tt('Connect Stripe', 'Connecter Stripe')}</button>}
        {st?.connected && <button className="btn ghost" disabled={busy} onClick={() => call('status')}>{tt('Refresh status', 'Actualiser')}</button>}
        {st?.connected && <a className="btn ghost" href="https://dashboard.stripe.com" target="_blank" rel="noreferrer"><ExternalLink size={14} />Stripe</a>}
      </div>}
    </Card>
  );
}

type QboStatus = { connected: boolean; realm_id?: string; last_sync_at?: string; last_sync_result?: { invoices: number; payments: number; customers: number; skipped: number; errors: string[] }; invoices_synced?: number };

/** QuickBooks Online: connect once, then push sent invoices and payments with one button (safe to repeat). */
export function QuickBooksCard() {
  const { tt, date } = useT(); const c = useStore(s => s.company); const role = useStore(s => s.role);
  const [st, setSt] = useState<QboStatus | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  async function load() {
    if (!c) return;
    const { data, error } = await sb().rpc('qbo_status', { p_company: c.id });
    if (error) setErr(error.message); else setSt((data as QboStatus[])?.[0] ?? { connected: false });
  }
  async function fn(name: 'qbo-connect' | 'qbo-sync', body: Record<string, unknown>) {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const { data, error } = await sb().functions.invoke(name, { body });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      return data;
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('qbo');
    if (q) { if (q === 'error') setErr(tt('QuickBooks did not connect. Try again.', "QuickBooks ne s'est pas connecté. Réessayez.")); history.replaceState(null, '', location.pathname + location.hash); }
    void load();
  }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = st?.last_sync_result;
  return (
    <Card title="QuickBooks Online">
      <p className="muted small">{tt('Sent invoices and payments go into your QuickBooks automatically when you press Sync. Customers are matched by name or created. Running it again never makes duplicates.', 'Les factures envoyées et les paiements vont dans QuickBooks quand vous appuyez sur Synchroniser. Aucun doublon si vous recommencez.')}</p>
      <div className="row">{st?.connected ? <Pill tone="green">{tt('Connected', 'Connecté')}</Pill> : <Pill tone="grey">{tt('Not connected', 'Non connecté')}</Pill>}
        {st?.last_sync_at && <span className="muted small">{tt('Last sync', 'Dernière synchro')} {date(st.last_sync_at)} · {st.invoices_synced ?? 0} {tt('invoices in QuickBooks', 'factures dans QuickBooks')}</span>}</div>
      {r && (r.invoices + r.payments > 0 || r.errors.length > 0) && <p className="small">{tt(`Last run: ${r.invoices} invoices, ${r.payments} payments, ${r.customers} new customers.`, `Dernière synchro : ${r.invoices} factures, ${r.payments} paiements, ${r.customers} nouveaux clients.`)}</p>}
      {r?.errors?.length ? <div className="banner warn small">{r.errors.slice(0, 3).map(e => <div key={e}>{e}</div>)}{r.errors.length > 3 && <div>+{r.errors.length - 3}</div>}</div> : null}
      {msg && <div className="banner good">{msg}</div>}
      {err && <div className="banner bad">{err}</div>}
      <div className="row">
        {role === 'owner' && !st?.connected && <button className="btn primary" disabled={busy} onClick={async () => { const d = await fn('qbo-connect', { action: 'start', return_url: `${location.origin}${location.pathname}` }); if (d?.url) location.href = d.url; }}>{tt('Connect QuickBooks', 'Connecter QuickBooks')}</button>}
        {st?.connected && <button className="btn primary" disabled={busy} onClick={async () => { const d = await fn('qbo-sync', {}); if (d) { setMsg(tt(`Synced: ${d.invoices} invoices, ${d.payments} payments.`, `Synchronisé : ${d.invoices} factures, ${d.payments} paiements.`)); void load(); } }}>{busy ? tt('Syncing…', 'Synchro…') : tt('Sync now', 'Synchroniser')}</button>}
        {st?.connected && role === 'owner' && <button className="btn ghost" disabled={busy} onClick={async () => { const { error } = await sb().rpc('qbo_disconnect', { p_company: c!.id }); if (error) setErr(error.message); else void load(); }}>{tt('Disconnect', 'Déconnecter')}</button>}
      </div>
    </Card>
  );
}
