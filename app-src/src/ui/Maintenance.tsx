// Maintenance: preventive maintenance due by km / engine hours / days, driver inspections (DVIR) whose defects become
// work orders, and the shop bay board.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, ClipboardList, Warehouse, Wrench, Check, Plus, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { pmDue } from '../data/seed2';
import { uid } from '../domain/lines';
import type { Dvir, PmSchedule } from '../domain/fleet';
import { Card, PageHeader, Pill, Tabs, Empty, Drawer, Bar } from './kit';

export const DVIR_ITEMS = ['Tires and wheels', 'Lug nuts', 'Brakes and air lines', 'Lights and reflectors', 'Coupling devices', 'Steering', 'Horn and wipers', 'Mirrors', 'Fluid leaks'];

export function MaintenancePage() {
  const { tt } = useT();
  const [tab, setTab] = useState<'pm' | 'dvir' | 'bays'>('pm');
  const s = useStore(x => x);
  const overdue = useMemo(() => s.pm.filter(p => { const u = s.units.find(x => x.id === p.unitId); return u && pmDue(p, u).overdue; }).length, [s.pm, s.units]);
  const openDvir = s.dvirs.filter(d => d.status === 'open').length;
  return (
    <>
      <PageHeader title={tt('Maintenance', 'Entretien')} sub={tt('Preventive maintenance by kilometres, engine hours or calendar; driver inspection defects; shop bays.', 'Entretien préventif par km, heures moteur ou calendrier; défauts d’inspection; baies de l’atelier.')} />
      <Tabs value={tab} onChange={setTab} items={[['pm', <span className="row tight" key="a"><CalendarClock size={15} />{tt('PM schedule', 'Calendrier PM')}</span>, overdue], ['dvir', <span className="row tight" key="b"><ClipboardList size={15} />{tt('Driver inspections', 'Inspections')}</span>, openDvir], ['bays', <span className="row tight" key="c"><Warehouse size={15} />{tt('Shop bays', 'Baies')}</span>]]} />
      {tab === 'pm' && <PmTab />}
      {tab === 'dvir' && <DvirTab />}
      {tab === 'bays' && <BaysTab />}
    </>
  );
}

function PmTab() {
  const { tt } = useT(); const nav = useNavigate(); const s = useStore(x => x);
  const [fleetF, setFleetF] = useState(''); const [stF, setStF] = useState<'due' | 'all'>('due'); const [picked, setPicked] = useState<string[]>([]); const [add, setAdd] = useState(false);
  const rows = useMemo(() => s.pm.map(p => { const u = s.units.find(x => x.id === p.unitId)!; return { p, u, d: u ? pmDue(p, u) : undefined }; })
    .filter(r => r.u && r.d && (!fleetF || r.u.fleetId === fleetF) && (stF === 'all' || r.d.pct >= 0.85)).sort((a, b) => b.d!.pct - a.d!.pct), [s.pm, s.units, fleetF, stF]);
  const sameUnit = picked.length > 0 && new Set(s.pm.filter(p => picked.includes(p.id)).map(p => p.unitId)).size === 1;
  return (
    <Card pad={false}>
      <div className="tbar">
        <select value={fleetF} onChange={e => setFleetF(e.target.value)} style={{ width: 'auto' }}><option value="">{tt('All fleets', 'Toutes les flottes')}</option>{s.fleets.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
        <div className="seg"><button className={stF === 'due' ? 'on' : ''} onClick={() => setStF('due')}>{tt('Due and overdue', 'Dus et en retard')}</button><button className={stF === 'all' ? 'on' : ''} onClick={() => setStF('all')}>{tt('All tasks', 'Toutes')}</button></div>
        <span className="r" style={{ marginLeft: 'auto' }} />
        <button className="btn sm" onClick={() => setAdd(true)}><Plus size={14} />{tt('Add PM task', 'Ajouter une tâche')}</button>
        <button className="btn sm primary" disabled={!sameUnit} title={tt('Pick tasks on one unit', 'Choisissez des tâches d’une même unité')} onClick={() => { const j = actions.pmToJob(picked); setPicked([]); if (j) nav(`/jobs/${j}`); }}><Wrench size={14} />{tt('Create shop work order', 'Créer un bon d’atelier')}</button>
      </div>
      {!rows.length ? <Empty icon={<CheckCircle2 size={28} />} title={tt('Nothing due', 'Rien à faire')}>{tt('Every PM task is more than 15% away from due.', 'Toutes les tâches sont loin de l’échéance.')}</Empty> :
        <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th /><th>{tt('Unit', 'Unité')}</th><th>{tt('Fleet', 'Flotte')}</th><th>{tt('Task', 'Tâche')}</th><th>{tt('Interval', 'Intervalle')}</th><th style={{ width: 160 }}>{tt('Progress', 'Progression')}</th><th>{tt('Due', 'Échéance')}</th><th /></tr></thead>
          <tbody>{rows.slice(0, 200).map(({ p, u, d }) => <tr key={p.id}>
            <td><input type="checkbox" checked={picked.includes(p.id)} onChange={e => setPicked(e.target.checked ? [...picked, p.id] : picked.filter(x => x !== p.id))} /></td>
            <td><Link to={`/units/${u.id}`}><b>{u.number}</b></Link></td><td>{s.fleets.find(f => f.id === u.fleetId)?.name}</td><td>{p.task}</td>
            <td className="muted small">{[p.everyKm && `${p.everyKm.toLocaleString()} km`, p.everyHours && `${p.everyHours} h`, p.everyDays && `${p.everyDays} d`].filter(Boolean).join(' / ')}</td>
            <td><Bar value={Math.min(1, d!.pct)} max={1} tone={d!.overdue ? 'red' : d!.soon ? 'amber' : 'green'} /></td>
            <td>{d!.overdue ? <Pill tone="red">{d!.dueText}</Pill> : d!.soon ? <Pill tone="amber">{d!.dueText}</Pill> : <span className="muted">{d!.dueText}</span>}</td>
            <td><button className="btn sm ghost" onClick={() => actions.completePm(p.id)}><Check size={14} />{tt('Done', 'Fait')}</button></td>
          </tr>)}</tbody></table></div>}
      <AddPm open={add} onClose={() => setAdd(false)} />
    </Card>
  );
}

function AddPm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tt } = useT(); const s = useStore(x => x);
  const [unitId, setUnit] = useState(''); const [task, setTask] = useState(''); const [km, setKm] = useState(''); const [hrs, setHrs] = useState(''); const [days, setDays] = useState('');
  return (
    <Drawer open={open} onClose={onClose} title={tt('Add PM task', 'Ajouter une tâche PM')}>
      <form className="stack" onSubmit={e => { e.preventDefault(); const u = s.units.find(x => x.id === unitId); if (!u) return; const p: PmSchedule = { id: uid('pm'), unitId, task, everyKm: +km || undefined, everyHours: +hrs || undefined, everyDays: +days || undefined, lastKm: u.odometerKm, lastHours: u.engineHours, lastAt: new Date().toISOString() }; actions.upsertPm(p); onClose(); }}>
        <label className="f">{tt('Unit', 'Unité')}<select required value={unitId} onChange={e => setUnit(e.target.value)}><option value="">—</option>{s.fleets.map(f => <optgroup key={f.id} label={f.name}>{s.units.filter(u => u.fleetId === f.id).map(u => <option key={u.id} value={u.id}>{u.number} · {u.make}</option>)}</optgroup>)}</select></label>
        <label className="f">{tt('Task', 'Tâche')}<input required value={task} onChange={e => setTask(e.target.value)} placeholder={tt('e.g. Engine oil and filters', 'ex. Huile moteur et filtres')} /></label>
        <div className="grid3"><label className="f">{tt('Every km', 'Tous les km')}<input type="number" value={km} onChange={e => setKm(e.target.value)} /></label><label className="f">{tt('Every engine h', 'Toutes les h')}<input type="number" value={hrs} onChange={e => setHrs(e.target.value)} /></label><label className="f">{tt('Every days', 'Tous les jours')}<input type="number" value={days} onChange={e => setDays(e.target.value)} /></label></div>
        <p className="muted small">{tt('Whichever comes first. Counting starts from today’s odometer and engine hours.', 'Le premier atteint. Le compte part de l’odomètre et des heures actuels.')}</p>
        <button className="btn primary" disabled={!km && !hrs && !days}>{tt('Add', 'Ajouter')}</button>
      </form>
    </Drawer>
  );
}

export function DvirList({ list, canConvert }: { list: Dvir[]; canConvert: boolean }) {
  const { tt, date, time } = useT(); const nav = useNavigate(); const s = useStore(x => x);
  const [open, setOpen] = useState<string>();
  return (
    <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('When', 'Quand')}</th><th>{tt('Unit', 'Unité')}</th><th>{tt('Fleet', 'Flotte')}</th><th>{tt('Driver', 'Chauffeur')}</th><th>{tt('Result', 'Résultat')}</th><th /></tr></thead>
      <tbody>{list.slice(0, 150).map(d => { const u = s.units.find(x => x.id === d.unitId); const bad = d.items.filter(i => !i.ok); return [
        <tr key={d.id} className="click" onClick={() => setOpen(open === d.id ? undefined : d.id)}>
          <td>{date(d.at)} {time(d.at)}</td><td><b>{u?.number}</b></td><td>{s.fleets.find(f => f.id === d.fleetId)?.name}</td><td>{d.driver}</td>
          <td>{bad.length ? <span className="flag"><AlertTriangle size={13} />{bad.map(b => b.item).join(', ')}</span> : <Pill tone="green">{tt('No defects', 'Aucun défaut')}</Pill>}</td>
          <td onClick={e => e.stopPropagation()}>{d.status === 'open' && canConvert ? <button className="btn sm primary" onClick={() => { const j = actions.dvirToJob(d.id); if (j) nav(`/jobs/${j}`); }}><Wrench size={14} />{tt('Create work order', 'Créer un bon')}</button>
            : d.status === 'converted' ? (d.jobId && canConvert ? <Link to={`/jobs/${d.jobId}`}><Pill tone="blue">{tt('Work order', 'Bon de travail')}</Pill></Link> : <Pill tone="blue">{tt('In repair', 'En réparation')}</Pill>) : d.status === 'open' ? <Pill tone="amber">{tt('Reported to shop', 'Signalé à l’atelier')}</Pill> : null}</td>
        </tr>,
        open === d.id && <tr key={d.id + 'x'}><td colSpan={6} className="wrap"><div className="dvir-items">{d.items.map(i => <span key={i.item} className={i.ok ? 'ok' : 'bad'}>{i.ok ? '✓' : '✗'} {i.item}{i.note ? `: ${i.note}` : ''}</span>)}</div>{d.odometerKm && <span className="muted small">{tt('Odometer', 'Odomètre')} {d.odometerKm.toLocaleString()} km</span>}</td></tr>,
      ]; })}</tbody></table>
      {!list.length && <Empty title={tt('No inspections', 'Aucune inspection')} />}
    </div>
  );
}

function DvirTab() {
  const { tt } = useT(); const s = useStore(x => x);
  const [f, setF] = useState<'open' | 'all'>('open');
  const list = s.dvirs.filter(d => f === 'all' || d.status === 'open').sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Card pad={false}>
      <div className="tbar"><div className="seg"><button className={f === 'open' ? 'on' : ''} onClick={() => setF('open')}>{tt('Open defects', 'Défauts ouverts')} ({s.dvirs.filter(d => d.status === 'open').length})</button><button className={f === 'all' ? 'on' : ''} onClick={() => setF('all')}>{tt('All inspections', 'Toutes')} ({s.dvirs.length})</button></div>
        <span className="muted small">{tt('Drivers submit inspections in the fleet portal (or through the telematics app). Defects land here for triage.', 'Les chauffeurs soumettent les inspections dans le portail. Les défauts arrivent ici.')}</span></div>
      <DvirList list={list} canConvert />
    </Card>
  );
}

function BaysTab() {
  const { tt, time } = useT(); const st = useStatus(); const s = useStore(x => x); const nav = useNavigate();
  const shop = s.jobs.filter(j => j.type === 'shop' && ['new', 'dispatched', 'recorded', 'review'].includes(j.status));
  return (
    <div className="bays">
      {[...s.bays, { id: '', name: tt('Not in a bay', 'Sans baie') }].map(b => { const list = shop.filter(j => (j.bayId ?? '') === b.id); return (
        <Card key={b.id || 'none'} title={<span className="row tight"><Warehouse size={15} />{b.name}</span>} actions={<span className="muted small">{list.length}</span>}>
          {!list.length && <p className="muted small">{tt('Free', 'Libre')}</p>}
          {list.map(j => <div key={j.id} className="bay-job">
            <button className="link-btn" onClick={() => nav(`/jobs/${j.id}`)}><b>#{j.number} · {j.unit || '—'}</b></button>
            <div className="muted small">{s.fleets.find(f => f.id === j.fleetId)?.name} · {j.description}</div>
            <div className="row tight"><Pill k={j.status} /><span className="small">{j.techName ?? tt('Unassigned', 'Non assigné')} · {time(j.scheduledAt)}</span>
              <select value={j.bayId ?? ''} onChange={e => actions.updateJob(j.id, { bayId: e.target.value || undefined }, `moved to ${s.bays.find(x => x.id === e.target.value)?.name ?? 'no bay'}`)} style={{ width: 'auto', marginLeft: 'auto', padding: '2px 6px' }}>{[...s.bays, { id: '', name: '—' }].map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            <span className="muted small">{st(j.type)}</span>
          </div>)}
        </Card>); })}
    </div>
  );
}

/** Fleet portal: maintenance due on the fleet's units + submit a driver inspection. */
export function PortalMaintenance() {
  const { tt } = useT(); const s = useStore(x => x);
  const fid = s.portalFleetId; const units = s.units.filter(u => u.fleetId === fid);
  const [unitId, setUnit] = useState(''); const [driver, setDriver] = useState(''); const [items, setItems] = useState(DVIR_ITEMS.map(item => ({ item, ok: true, note: '' }))); const [done, setDone] = useState(false);
  const due = s.pm.filter(p => units.some(u => u.id === p.unitId)).map(p => ({ p, u: units.find(u => u.id === p.unitId)!, d: pmDue(p, units.find(u => u.id === p.unitId)!) })).filter(r => r.d.pct >= 0.85).sort((a, b) => b.d.pct - a.d.pct);
  return (
    <>
      <PageHeader title={tt('Maintenance and inspections', 'Entretien et inspections')} sub={tt('What is due on your units, and the daily driver inspection. Defects go straight to your tire and service shop.', 'Ce qui est dû sur vos unités, et l’inspection quotidienne. Les défauts vont directement à l’atelier.')} />
      <div className="grid-dash2">
        <Card title={tt('Driver inspection (DVIR)', 'Inspection du chauffeur')}>
          {done ? <div className="stack"><div className="note-ok">{tt('Inspection submitted. Any defects are now with the shop.', 'Inspection envoyée. Les défauts sont transmis à l’atelier.')}</div><button className="btn" onClick={() => { setDone(false); setItems(DVIR_ITEMS.map(item => ({ item, ok: true, note: '' }))); }}>{tt('New inspection', 'Nouvelle inspection')}</button></div> :
            <form className="stack" onSubmit={e => { e.preventDefault(); const u = units.find(x => x.id === unitId); if (!u || !fid) return; actions.addDvir({ unitId, fleetId: fid, driver: driver || 'Driver', at: new Date().toISOString(), odometerKm: u.odometerKm, items: items.map(i => ({ item: i.item, ok: i.ok, note: i.note || undefined })) }); setDone(true); }}>
              <div className="grid2"><label className="f">{tt('Unit', 'Unité')}<select required value={unitId} onChange={e => setUnit(e.target.value)}><option value="">—</option>{units.map(u => <option key={u.id} value={u.id}>{u.number} · {u.make}</option>)}</select></label>
                <label className="f">{tt('Driver', 'Chauffeur')}<input required value={driver} onChange={e => setDriver(e.target.value)} /></label></div>
              {items.map((i, k) => <div key={i.item} className="dvir-row"><span>{i.item}</span><div className="seg"><button type="button" className={i.ok ? 'on' : ''} onClick={() => setItems(items.map((x, n) => (n === k ? { ...x, ok: true } : x)))}>OK</button><button type="button" className={!i.ok ? 'on bad' : ''} onClick={() => setItems(items.map((x, n) => (n === k ? { ...x, ok: false } : x)))}>{tt('Defect', 'Défaut')}</button></div>
                {!i.ok && <input placeholder={tt('Describe the defect', 'Décrivez le défaut')} value={i.note} onChange={e => setItems(items.map((x, n) => (n === k ? { ...x, note: e.target.value } : x)))} />}</div>)}
              <button className="btn primary">{tt('Submit inspection', 'Envoyer l’inspection')}</button>
            </form>}
        </Card>
        <Card title={tt('Maintenance due soon', 'Entretien à venir')} pad={false}>
          {!due.length ? <p className="muted" style={{ padding: 14 }}>{tt('Nothing due.', 'Rien de dû.')}</p> : <table className="t"><tbody>{due.slice(0, 14).map(({ p, u, d }) => <tr key={p.id}><td><b>{u.number}</b></td><td>{p.task}</td><td>{d.overdue ? <Pill tone="red">{d.dueText}</Pill> : <Pill tone="amber">{d.dueText}</Pill>}</td></tr>)}</tbody></table>}
        </Card>
      </div>
      <Card title={tt('Recent inspections', 'Inspections récentes')} pad={false}><DvirList list={s.dvirs.filter(d => d.fleetId === fid).sort((a, b) => b.at.localeCompare(a.at))} canConvert={false} /></Card>
    </>
  );
}
