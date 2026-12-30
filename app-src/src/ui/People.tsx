// People & access (hosted mode): who can sign in, invite by email, revoke, remove.
import { useEffect, useState, type FormEvent } from 'react';
import { MailPlus, Trash2, X } from 'lucide-react';
import { z } from 'zod';
import { useStore } from '../store';
import { useT } from '../i18n';
import { Card, Pill } from './kit';
import { invitePerson, listPeople, removePerson, revokeInvite, type Invite, type Person } from '../backend/sync';

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const ROLE: Record<string, [string, string]> = { owner: ['Owner', 'Propriétaire'], office: ['Office', 'Bureau'], tech: ['Technician', 'Technicien'], fleet: ['Fleet contact', 'Contact flotte'] };

export function PeopleAccess() {
  const { tt, lang, date } = useT(); const s = useStore(x => x);
  const [data, setData] = useState<{ people: Person[]; invites: Invite[] } | null>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ email: '', role: 'tech' as Invite['role'], fleetId: '', techId: '', name: '' });
  const L = (k: string) => ROLE[k]?.[lang === 'fr' ? 1 : 0] ?? k;
  const fleetName = (id?: string) => s.fleets.find(x => x.id === id)?.name;
  const load = () => listPeople().then(setData).catch(e => setErr(e instanceof Error ? e.message : String(e)));
  useEffect(() => { void load(); }, []);

  async function send(ev: FormEvent) {
    ev.preventDefault(); setErr(''); setMsg('');
    const e = emailSchema.safeParse(f.email);
    if (!e.success) return setErr(tt('Enter a valid email.', 'Entrez un courriel valide.'));
    if (f.role === 'fleet' && !f.fleetId) return setErr(tt('Pick the fleet this contact belongs to.', 'Choisissez la flotte de ce contact.'));
    setBusy(true);
    try {
      const r = await invitePerson({ email: e.data, role: f.role, fleetId: f.role === 'fleet' ? f.fleetId : undefined, techId: f.role === 'tech' && f.techId ? f.techId : undefined, name: f.name || undefined });
      setMsg(r.emailed ? tt(`Invite sent to ${e.data}.`, `Invitation envoyée à ${e.data}.`) : tt(`Invite saved, but the email did not send (${r.reason ?? 'email not set up'}). Ask them to sign in with ${e.data}.`, `Invitation enregistrée, mais le courriel n’a pas été envoyé. Demandez-leur de se connecter avec ${e.data}.`));
      setF({ ...f, email: '', name: '', techId: '' }); await load();
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); }
  }
  async function act(fn: () => Promise<unknown>) { setErr(''); try { await fn(); await load(); } catch (x) { setErr(x instanceof Error ? x.message : String(x)); } }

  const open = (data?.invites ?? []).filter(i => !i.acceptedAt && !i.revokedAt && new Date(i.expiresAt) > new Date());
  const linkable = s.techs.filter(t => !(t as { userId?: string }).userId);
  return (
    <Card title={tt('People & access', 'Personnes et accès')}>
      <p className="muted small">{tt('Everyone signs in with their own email. Owners and office staff must use an authenticator app.', 'Chacun se connecte avec son propre courriel. Propriétaires et bureau doivent utiliser une appli d’authentification.')}</p>
      {data && <table className="t compact"><tbody>{data.people.map(p => <tr key={p.userId}>
        <td><b>{p.displayName ?? p.email ?? '—'}</b><div className="muted small">{p.email}</div></td>
        <td><Pill tone={p.role === 'owner' ? 'violet' : p.role === 'fleet' ? 'amber' : 'blue'}>{L(p.role)}</Pill>{p.fleetId && <span className="muted small"> · {fleetName(p.fleetId)}</span>}</td>
        <td className="num">{p.role !== 'owner' && <button className="btn sm ghost" title={tt('Remove access', 'Retirer l’accès')} onClick={() => act(() => removePerson(p.userId))}><Trash2 size={14} /></button>}</td>
      </tr>)}
        {open.map(i => <tr key={i.id} className="muted">
          <td>{i.displayName ?? i.email}<div className="small">{i.email}</div></td>
          <td><Pill tone="grey">{tt('Invited', 'Invité')}</Pill> <span className="small">{L(i.role)} · {tt('until', 'jusqu’au')} {date(i.expiresAt)}</span></td>
          <td className="num"><button className="btn sm ghost" title={tt('Cancel invite', 'Annuler')} onClick={() => act(() => revokeInvite(i.id))}><X size={14} /></button></td>
        </tr>)}</tbody></table>}
      <form className="stack" onSubmit={send}>
        <div className="grid2">
          <label className="f">{tt('Email', 'Courriel')}<input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} autoComplete="off" required /></label>
          <label className="f">{tt('Role', 'Rôle')}<select value={f.role} onChange={e => setF({ ...f, role: e.target.value as Invite['role'] })}>
            <option value="tech">{L('tech')}</option><option value="office">{L('office')}</option><option value="fleet">{L('fleet')}</option></select></label>
          <label className="f">{tt('Name (optional)', 'Nom (facultatif)')}<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} maxLength={80} /></label>
          {f.role === 'fleet' && <label className="f">{tt('Fleet', 'Flotte')}<select value={f.fleetId} onChange={e => setF({ ...f, fleetId: e.target.value })}><option value="">—</option>{s.fleets.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
          {f.role === 'tech' && linkable.length > 0 && <label className="f">{tt('Link to technician', 'Lier au technicien')}<select value={f.techId} onChange={e => setF({ ...f, techId: e.target.value })}><option value="">—</option>{linkable.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
        </div>
        {err && <div className="banner bad">{err}</div>}{msg && <div className="banner good">{msg}</div>}
        <button className="btn primary" disabled={busy}><MailPlus size={16} />{tt('Send invite', 'Envoyer l’invitation')}</button>
      </form>
    </Card>
  );
}
