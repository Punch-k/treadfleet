import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { List, Columns3, Plus, Download } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { jobTotal, money } from '../data/selectors';
import type { Job } from '../domain/types';
import { Card, PageHeader, Pill, Tabs, SearchBox, Drawer, Avatar, Empty } from './kit';

const ORDER: Job['status'][] = ['new', 'dispatched', 'recorded', 'review', 'approved', 'sent', 'closed'];

export function JobsPage() {
  const { tt, lang, date, time } = useT(); const st = useStatus(); const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const s = useStore(x => x);
  const [tab, setTab] = useState<'active' | 'review' | 'done' | 'all'>('active');
  const [view, setView] = useState<'list' | 'board'>('list');
  const [q, setQ] = useState(''); const [type, setType] = useState(''); const [tech, setTech] = useState(''); const [fleetF, setFleetF] = useState('');
  const fleet = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '—';
  const list = useMemo(() => s.jobs.filter(j =>
    (tab === 'all' || (tab === 'active' && ['new', 'dispatched', 'recorded'].includes(j.status)) || (tab === 'review' && ['review', 'approved'].includes(j.status)) || (tab === 'done' && ['sent', 'closed'].includes(j.status)))
    && (!type || j.type === type) && (!tech || j.techName === tech) && (!fleetF || j.fleetId === fleetF)
    && (!q || `${j.number} ${j.unit} ${j.po} ${j.invoiceNo ?? ''} ${fleet(j.fleetId)} ${j.location} ${j.description}`.toLowerCase().includes(q.toLowerCase()))
  ), [s.jobs, tab, type, tech, fleetF, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = (f: (j: Job) => boolean) => s.jobs.filter(f).length;
  const exportCsv = () => {
    const rows = [['job', 'status', 'type', 'fleet', 'unit', 'po', 'technician', 'scheduled', 'invoice', 'total']].concat(list.map(j => [String(j.number), j.status, j.type, fleet(j.fleetId), j.unit ?? '', j.po ?? '', j.techName ?? '', j.scheduledAt ?? '', j.invoiceNo ?? '', (jobTotal(j) / 100).toFixed(2)]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' })); a.download = 'jobs.csv'; a.click();
  };
  return (
    <>
      <PageHeader title={tt('Jobs', 'Travaux')} sub={tt('Road calls, yard checks and shop work, from request to paid invoice.', "Appels de service, vérifications en cour et travaux d'atelier, de la demande à la facture payée.")}
        actions={<><button className="btn" onClick={exportCsv}><Download size={16} />CSV</button><button className="btn primary" onClick={() => setSp({ new: '1' })}><Plus size={16} />{tt('New job', 'Nouveau travail')}</button></>} />
      <Tabs value={tab} onChange={setTab} items={[
        ['active', tt('In progress', 'En cours'), count(j => ['new', 'dispatched', 'recorded'].includes(j.status))],
        ['review', tt('To approve', 'À approuver'), count(j => ['review', 'approved'].includes(j.status))],
        ['done', tt('Invoiced', 'Facturés'), count(j => ['sent', 'closed'].includes(j.status))],
        ['all', tt('All', 'Tous'), s.jobs.length],
      ]} />
      <div className="filters">
        <SearchBox value={q} onChange={setQ} placeholder={tt('Search job, unit, PO, invoice…', 'Rechercher travail, unité, BC, facture…')} />
        <select aria-label={tt('Job type', 'Type de travail')} value={type} onChange={e => setType(e.target.value)}><option value="">{tt('All types', 'Tous les types')}</option>{(['road_call', 'yard_check', 'shop'] as const).map(t => <option key={t} value={t}>{st(t)}</option>)}</select>
        <select aria-label={tt('Fleet', 'Flotte')} value={fleetF} onChange={e => setFleetF(e.target.value)}><option value="">{tt('All fleets', 'Toutes les flottes')}</option>{s.fleets.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
        <select aria-label={tt('Technician', 'Technicien')} value={tech} onChange={e => setTech(e.target.value)}><option value="">{tt('All technicians', 'Tous les techniciens')}</option>{s.techs.map(t => <option key={t.id}>{t.name}</option>)}</select>
        <div className="seg" style={{ marginLeft: 'auto' }}><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} aria-label="List"><List size={15} /></button><button className={view === 'board' ? 'on' : ''} onClick={() => setView('board')} aria-label="Board"><Columns3 size={15} /></button></div>
      </div>

      {view === 'list' ? (
        <Card pad={false}>
          {!list.length ? <Empty title={tt('No jobs match', 'Aucun travail')} /> : (
            <div className="tscroll" tabIndex={0}><table className="t">
              <thead><tr><th>#</th><th>{tt('Status', 'Statut')}</th><th>{tt('Fleet / unit', 'Flotte / unité')}</th><th>{tt('Type', 'Type')}</th><th>{tt('When', 'Quand')}</th><th>{tt('Technician', 'Technicien')}</th><th>PO</th><th className="num">{tt('Total', 'Total')}</th></tr></thead>
              <tbody>{list.slice(0, 200).map(j => (
                <tr key={j.id} className="click" onClick={() => nav(`/jobs/${j.id}`)}>
                  <td className="mono">{j.number}</td>
                  <td><div className="row tight"><Pill k={j.status} />{j.priority === 'urgent' && !['sent', 'closed'].includes(j.status) && <Pill k="urgent" />}</div></td>
                  <td><b>{fleet(j.fleetId)}</b><div className="muted small">{j.unit ? `${tt('Unit', 'Unité')} ${j.unit} · ` : ''}{j.location}</div></td>
                  <td>{st(j.type)}</td>
                  <td className="nowrap">{date(j.scheduledAt ?? j.createdAt)} <span className="muted">{time(j.scheduledAt ?? j.createdAt)}</span></td>
                  <td>{j.techName ? <span className="row tight"><Avatar name={j.techName} color={s.techs.find(t => t.name === j.techName)?.color} size={22} />{j.techName}</span> : <span className="muted">{tt('Unassigned', 'Non assigné')}</span>}</td>
                  <td className="mono small">{j.po || <span className="muted">—</span>}</td>
                  <td className="num">{j.lines.length ? money(jobTotal(j), lang, 2) : '—'}</td>
                </tr>))}</tbody>
            </table></div>
          )}
          {list.length > 200 && <div className="muted small" style={{ padding: 12 }}>{tt(`Showing 200 of ${list.length}. Narrow with filters.`, `200 sur ${list.length} affichés. Filtrez pour réduire.`)}</div>}
        </Card>
      ) : (
        <div className="board">
          {ORDER.filter(o => list.some(j => j.status === o) || ['new', 'dispatched', 'review'].includes(o)).map(o => (
            <div key={o} className="col-k" onDragOver={e => e.preventDefault()} onDrop={e => { const id = e.dataTransfer.getData('text/plain'); if (['new', 'dispatched', 'recorded', 'review'].includes(o)) actions.updateJob(id, { status: o }, `moved to ${o}`); }}>
              <div className="col-h"><Pill k={o} /><span className="muted small">{list.filter(j => j.status === o).length}</span></div>
              {list.filter(j => j.status === o).slice(0, 30).map(j => (
                <button key={j.id} className={`kcard ${j.priority}`} draggable onDragStart={e => e.dataTransfer.setData('text/plain', j.id)} onClick={() => nav(`/jobs/${j.id}`)}>
                  <div className="row tight"><b>#{j.number}</b><span className="muted small">{st(j.type)}</span></div>
                  <div>{fleet(j.fleetId)}{j.unit ? ` · ${j.unit}` : ''}</div>
                  <div className="row tight muted small">{j.techName ?? tt('Unassigned', 'Non assigné')}{j.lines.length > 0 && <span style={{ marginLeft: 'auto' }}>{money(jobTotal(j), lang)}</span>}</div>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      <NewJob open={sp.get('new') === '1'} onClose={() => setSp({})} />
    </>
  );
}

export function NewJob({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tt } = useT(); const st = useStatus(); const nav = useNavigate();
  const s = useStore(x => x);
  const blank = { fleetId: '', unitId: '', po: '', location: '', description: '', type: 'road_call' as Job['type'], priority: 'normal' as NonNullable<Job['priority']>, techName: '', when: '' };
  const [f, setF] = useState(blank);
  useEffect(() => { if (open) setF(blank); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const units = s.units.filter(u => u.fleetId === f.fleetId);
  const fl = s.fleets.find(x => x.id === f.fleetId);
  const submit = () => {
    const u = s.units.find(x => x.id === f.unitId);
    const geo = s.jobs.find(j => j.fleetId === f.fleetId && j.lat);
    const id = actions.createJob({ fleetId: f.fleetId || undefined, unitId: u?.id, unit: u?.number ?? '', po: f.po, location: f.location, description: f.description, type: f.type, priority: f.priority, techName: f.techName || undefined, scheduledAt: f.when ? new Date(f.when).toISOString() : f.techName ? new Date().toISOString() : undefined, durationMin: f.type === 'yard_check' ? 180 : 90, lat: geo?.lat, lng: geo?.lng });
    onClose(); nav(`/jobs/${id}`);
  };
  return (
    <Drawer open={open} onClose={onClose} title={tt('New job', 'Nouveau travail')}>
      <form className="stack" onSubmit={e => { e.preventDefault(); submit(); }}>
        <div className="grid2">
          <label className="f">{tt('Type', 'Type')}<select value={f.type} onChange={e => setF({ ...f, type: e.target.value as Job['type'] })}>{(['road_call', 'yard_check', 'shop'] as const).map(t => <option key={t} value={t}>{st(t)}</option>)}</select></label>
          <label className="f">{tt('Priority', 'Priorité')}<select value={f.priority} onChange={e => setF({ ...f, priority: e.target.value as typeof f.priority })}>{(['urgent', 'high', 'normal'] as const).map(t => <option key={t} value={t}>{st(t)}</option>)}</select></label>
          <label className="f">{tt('Fleet', 'Flotte')}<select value={f.fleetId} onChange={e => setF({ ...f, fleetId: e.target.value, unitId: '' })} required><option value="">{tt('Choose…', 'Choisir…')}</option>{s.fleets.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="f">{tt('Unit', 'Unité')}<select value={f.unitId} onChange={e => setF({ ...f, unitId: e.target.value })} disabled={!f.fleetId}><option value="">{f.type === 'yard_check' ? tt('Whole yard', 'Toute la cour') : tt('Choose…', 'Choisir…')}</option>{units.map(u => <option key={u.id} value={u.id}>{u.number} · {u.make}</option>)}</select></label>
          <label className="f">PO{fl?.poRequired ? ' *' : ''}<input value={f.po} onChange={e => setF({ ...f, po: e.target.value })} placeholder={fl?.notes} /></label>
          <label className="f">{tt('Technician', 'Technicien')}<select value={f.techName} onChange={e => setF({ ...f, techName: e.target.value })}><option value="">{tt('Assign later', 'Assigner plus tard')}</option>{s.techs.map(t => <option key={t.id}>{t.name}</option>)}</select></label>
          <label className="f" style={{ gridColumn: 'span 2' }}>{tt('Location', 'Lieu')}<input value={f.location} onChange={e => setF({ ...f, location: e.target.value })} placeholder="Hwy 401 EB · km 362" /></label>
          <label className="f" style={{ gridColumn: 'span 2' }}>{tt('What is needed', 'Ce qui est demandé')}<input value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
          <label className="f">{tt('Scheduled', 'Planifié')}<input type="datetime-local" value={f.when} onChange={e => setF({ ...f, when: e.target.value })} /></label>
        </div>
        <div className="row"><button className="btn primary" type="submit">{tt('Create job', 'Créer le travail')}</button><button className="btn ghost" type="button" onClick={onClose}>{tt('Cancel', 'Annuler')}</button></div>
      </form>
    </Drawer>
  );
}
