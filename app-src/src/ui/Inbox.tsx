import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Mail, Voicemail, Phone, Plus, Archive, Globe } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { Card, PageHeader, Pill, Tabs, Empty } from './kit';
import type { Request } from '../domain/fleet';

const ICON: Record<Request['channel'], React.ReactNode> = { sms: <MessageSquare size={16} />, whatsapp: <MessageSquare size={16} />, email: <Mail size={16} />, voicemail: <Voicemail size={16} />, phone: <Phone size={16} />, portal: <Globe size={16} /> };

export function InboxPage() {
  const { tt, ago } = useT(); const st = useStatus(); const nav = useNavigate();
  const s = useStore(x => x);
  const [tab, setTab] = useState<'new' | 'converted' | 'dismissed'>('new');
  const list = s.requests.filter(r => r.status === tab).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const [sel, setSel] = useState<string | undefined>(list[0]?.id);
  const r = s.requests.find(x => x.id === sel);
  const fleet = (id?: string) => s.fleets.find(f => f.id === id);
  const [form, setForm] = useState<{ unit: string; po: string; location: string; type: 'road_call' | 'yard_check' | 'shop'; priority: 'urgent' | 'high' | 'normal' } | null>(null);
  const open = (x: Request) => { setSel(x.id); setForm({ unit: x.guess?.unit ?? '', po: x.guess?.po ?? '', location: x.guess?.location ?? '', type: x.guess?.type ?? 'road_call', priority: x.guess?.type === 'road_call' ? 'urgent' : 'normal' }); };
  const create = () => {
    if (!r || !form) return;
    const unit = s.units.find(u => u.fleetId === r.fleetId && u.number === form.unit);
    const geo = s.jobs.find(j => j.fleetId === r.fleetId && j.lat);
    const jid = actions.createJob({ fleetId: r.fleetId, unit: form.unit, unitId: unit?.id, po: form.po, location: form.location, type: form.type, priority: form.priority, description: r.text.slice(0, 80), requestId: r.id, lat: geo ? geo.lat! + 0.03 : undefined, lng: geo ? geo.lng! - 0.04 : undefined });
    actions.convertRequest(r.id, jid);
    nav('/dispatch');
  };
  return (
    <>
      <PageHeader title={tt('Inbox', 'Boîte de réception')} sub={tt('Texts, emails, WhatsApp and voicemails from fleets, in one place. Turn any of them into a job.', 'Textos, courriels, WhatsApp et messages vocaux des flottes, au même endroit. Transformez-les en travaux.')} />
      <Tabs value={tab} onChange={v => { setTab(v); setSel(undefined); setForm(null); }} items={[['new', tt('New', 'Nouveaux'), s.requests.filter(x => x.status === 'new').length], ['converted', tt('Turned into jobs', 'Devenus des travaux')], ['dismissed', tt('Dismissed', 'Écartés')]]} />
      <div className="inbox">
        <Card pad={false}>
          {list.map(x => (
            <button key={x.id} className={`in-row ${sel === x.id ? 'on' : ''}`} onClick={() => open(x)}>
              <span className="in-ch">{ICON[x.channel]}</span>
              <span className="grow"><span className="row tight"><b>{fleet(x.fleetId)?.name ?? x.from}</b><span className="muted small">{st(x.channel)} · {ago(x.receivedAt)}</span></span><span className="in-text">{x.text}</span></span>
            </button>
          ))}
          {!list.length && <Empty title={tt('Nothing here', 'Rien ici')} />}
        </Card>
        {r ? (
          <Card title={fleet(r.fleetId)?.name ?? r.from} actions={<Pill k={r.channel} />}>
            <p className="muted small" style={{ marginTop: 0 }}>{r.from} · {ago(r.receivedAt)}</p>
            <blockquote className="quote">{r.text}</blockquote>
            {r.status === 'new' && form && (
              <div className="stack">
                <div className="muted small" style={{ fontWeight: 700 }}>{tt('Create a job from this message', 'Créer un travail à partir de ce message')}</div>
                <div className="grid3">
                  <label className="f">{tt('Type', 'Type')}<select value={form.type} onChange={e => setForm({ ...form, type: e.target.value as typeof form.type })}>{(['road_call', 'yard_check', 'shop'] as const).map(t => <option key={t} value={t}>{st(t)}</option>)}</select></label>
                  <label className="f">{tt('Priority', 'Priorité')}<select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value as typeof form.priority })}>{(['urgent', 'high', 'normal'] as const).map(t => <option key={t} value={t}>{st(t)}</option>)}</select></label>
                  <label className="f">{tt('Unit', 'Unité')}<input value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })} /></label>
                  <label className="f">PO<input value={form.po} onChange={e => setForm({ ...form, po: e.target.value })} placeholder={fleet(r.fleetId)?.notes} /></label>
                  <label className="f" style={{ gridColumn: 'span 2' }}>{tt('Location', 'Lieu')}<input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} /></label>
                </div>
                <div className="row"><button className="btn primary" onClick={create}><Plus size={16} />{tt('Create job and dispatch', 'Créer et répartir')}</button><button className="btn ghost" onClick={() => { actions.dismissRequest(r.id); setSel(undefined); }}><Archive size={16} />{tt('Dismiss', 'Écarter')}</button></div>
              </div>
            )}
            {r.jobId && <button className="btn" onClick={() => nav(`/jobs/${r.jobId}`)}>{tt('Open job', 'Ouvrir le travail')}</button>}
          </Card>
        ) : <Card><Empty icon={<MessageSquare />} title={tt('Pick a message', 'Choisissez un message')} /></Card>}
      </div>
    </>
  );
}
