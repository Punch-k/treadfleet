// Text messages (hosted mode, Twilio): settings card + "text" buttons on jobs.
import { useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { useStore } from '../store';
import { useT } from '../i18n';
import { HOSTED, sb } from '../backend/supabase';
import { Card, Pill } from './kit';

type Kind = 'dispatch' | 'on_the_way' | 'done' | 'retorque';
async function smsCall(body: Record<string, unknown>) {
  const { data, error } = await sb().functions.invoke('sms', { body });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  return data;
}

export function TextsCard() {
  const { tt } = useT(); const role = useStore(s => s.role);
  const [num, setNum] = useState<string | null>(null); const [input, setInput] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { smsCall({ action: 'status' }).then(d => setNum(d?.number ?? null)).catch(() => undefined); }, []);
  return (
    <Card title={tt('Text messages', 'Messages texte')}>
      <p className="muted small">{tt('Your shop’s own text number. Fleets text it and the message lands in your Inbox; you and your techs send job texts (new job, on the way, done, re-torque reminder) from the job.', 'Le numéro texte de votre atelier. Les textos des flottes arrivent dans la boîte de réception; vous et vos techniciens envoyez les textos de travail depuis le travail.')}</p>
      <div className="row">{num ? <Pill tone="green">{num}</Pill> : <Pill tone="grey">{tt('Not set up', 'Non configuré')}</Pill>}</div>
      {err && <div className="banner bad">{err}</div>}
      {role === 'owner' && !num && <form className="row" onSubmit={async e => { e.preventDefault(); setErr(''); setBusy(true); try { const d = await smsCall({ action: 'claim_number', number: input }); setNum(d.number); } catch (x) { setErr(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); } }}>
        <input inputMode="tel" placeholder="403-555-0100" value={input} onChange={e => setInput(e.target.value)} aria-label={tt('Text number', 'Numéro texte')} />
        <button className="btn primary" disabled={busy || !input.trim()}>{tt('Use this number', 'Utiliser ce numéro')}</button>
      </form>}
    </Card>
  );
}

/** Buttons that text the tech or the fleet about this job. Shows nothing in demo mode. */
export function TextButtons({ jobId, to, kinds }: { jobId: string; to: 'tech' | 'fleet'; kinds: Kind[] }) {
  const { tt } = useT(); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  if (!HOSTED) return null;
  const label: Record<Kind, string> = { dispatch: tt('Text job to tech', 'Texter le travail au tech'), on_the_way: tt('Text fleet: on the way', 'Texter : en route'), done: tt('Text fleet: done', 'Texter : terminé'), retorque: tt('Text re-torque reminder', 'Texter rappel de resserrage') };
  return <span className="row tight">
    {kinds.map(k => <button key={k} className="btn ghost sm" disabled={busy} onClick={async () => { setBusy(true); setMsg(''); try { const d = await smsCall({ action: 'send', job_id: jobId, to, kind: k }); setMsg(tt(`Sent to ${d.to}`, `Envoyé à ${d.to}`)); } catch (x) { setMsg(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); } }}><MessageSquare size={14} />{label[k]}</button>)}
    {msg && <span className="muted small" role="status">{msg}</span>}
  </span>;
}

/** Owner view of app crashes reported from the shop's phones and computers (last 30 days). */
export function AppHealthCard() {
  const { tt, lang } = useT(); const role = useStore(s => s.role);
  const [rows, setRows] = useState<Array<{ id: number; at: string; message: string; route: string | null }> | null>(null);
  useEffect(() => { if (role === 'owner') void sb().from('client_errors').select('id, at, message, route').order('at', { ascending: false }).limit(20).then(r => setRows(r.data ?? [])); }, [role]);
  if (role !== 'owner' || !rows) return null;
  return (
    <Card title={tt('App problems (last 30 days)', 'Problèmes de l’appli (30 jours)')}>
      {!rows.length ? <p className="muted small">{tt('No crashes reported. Problems on any phone or computer in your shop show up here automatically.', 'Aucun plantage signalé. Les problèmes sur les appareils de votre atelier apparaissent ici.')}</p>
        : <ul className="feed">{rows.map(r => <li key={r.id}><span className="muted small">{new Date(r.at).toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'short', timeStyle: 'short' })}</span><span className="small">{r.message}{r.route ? <span className="muted"> · {r.route}</span> : null}</span></li>)}</ul>}
    </Card>
  );
}
