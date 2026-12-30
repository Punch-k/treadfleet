import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Truck } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { invStatus, jobTotal, money, tireForecasts } from '../data/selectors';
import { positionsFor, posKey, wearForecast } from '../domain/fleet';
import { uid } from '../domain/lines';
import type { Fleet } from '../domain/types';
import { CustomerImportButton } from './CustomerImport';
import { Card, PageHeader, Pill, Tabs, SearchBox, Drawer, Stat, Tread, Empty } from './kit';
import { WheelDiagram, TreadLegend } from './WheelDiagram';
import { FleetAccount } from './FleetAccount';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';

export function FleetsPage() {
  const { tt, lang } = useT(); const nav = useNavigate(); const s = useStore(x => x);
  const [q, setQ] = useState(''); const [edit, setEdit] = useState<Fleet | null>(null);
  const rows = s.fleets.filter(f => f.name.toLowerCase().includes(q.toLowerCase())).map(f => {
    const jobs = s.jobs.filter(j => j.fleetId === f.id);
    const ytd = jobs.filter(j => j.approvedAt).reduce((a, j) => a + jobTotal(j), 0);
    const owing = jobs.filter(j => ['sent', 'overdue'].includes(invStatus(j) ?? '')).reduce((a, j) => a + jobTotal(j), 0);
    const overdue = jobs.filter(j => invStatus(j) === 'overdue').reduce((a, j) => a + jobTotal(j), 0);
    return { f, units: s.units.filter(u => u.fleetId === f.id).length, open: jobs.filter(j => !['sent', 'closed'].includes(j.status)).length, ytd, owing, overdue };
  }).sort((a, b) => b.ytd - a.ytd);
  return (
    <>
      <PageHeader title={tt('Fleets', 'Flottes')} sub={tt('Your customers: their units, PO rules, spend and what they owe.', 'Vos clients : unités, règles de BC, dépenses et soldes.')} actions={<><CustomerImportButton /><button className="btn primary" onClick={() => setEdit({ id: uid('f'), name: '', poRequired: true })}><Plus size={16} />{tt('Add fleet', 'Ajouter une flotte')}</button></>} />
      <div className="filters"><SearchBox value={q} onChange={setQ} placeholder={tt('Search fleets', 'Rechercher une flotte')} /></div>
      <Card pad={false}><div className="tscroll" tabIndex={0}><table className="t">
        <thead><tr><th>{tt('Fleet', 'Flotte')}</th><th className="num">{tt('Units', 'Unités')}</th><th className="num">{tt('Open jobs', 'Travaux ouverts')}</th><th>{tt('PO rule', 'Règle BC')}</th><th className="num">{tt('Invoiced (12 wk)', 'Facturé (12 sem.)')}</th><th className="num">{tt('Owing', 'Dû')}</th><th className="num">{tt('Overdue', 'En retard')}</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.f.id} className="click" onClick={() => nav(`/fleets/${r.f.id}`)}>
            <td><b>{r.f.name}</b><div className="muted small">{r.f.apEmail}</div></td><td className="num">{r.units}</td><td className="num">{r.open}</td>
            <td>{r.f.poRequired ? <Pill tone="blue">{r.f.notes || tt('Required', 'Obligatoire')}</Pill> : <span className="muted">{tt('Not required', 'Non requis')}</span>}</td>
            <td className="num">{money(r.ytd, lang)}</td><td className="num">{money(r.owing, lang)}</td><td className="num">{r.overdue ? <span className="red-t">{money(r.overdue, lang)}</span> : '—'}</td>
          </tr>))}</tbody>
      </table></div>{!rows.length && <Empty title={tt('No fleets', 'Aucune flotte')} />}</Card>
      <FleetEditor fleet={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function FleetEditor({ fleet, onClose }: { fleet: Fleet | null; onClose: () => void }) {
  const { tt } = useT(); const [f, setF] = useState<Fleet | null>(fleet);
  if (fleet && f?.id !== fleet.id) setF(fleet);
  return (
    <Drawer open={!!fleet} onClose={onClose} title={tt('Fleet', 'Flotte')}>
      {f && <form className="stack" onSubmit={e => { e.preventDefault(); if (f.name.trim()) { actions.upsertFleet(f); onClose(); } }}>
        <label className="f">{tt('Name', 'Nom')}<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required autoFocus /></label>
        <label className="f">{tt('Accounts payable email', 'Courriel des comptes fournisseurs')}<input type="email" value={f.apEmail ?? ''} onChange={e => setF({ ...f, apEmail: e.target.value })} /></label>
        <label className="chk"><input type="checkbox" checked={f.poRequired} onChange={e => setF({ ...f, poRequired: e.target.checked })} />{tt('PO required on every invoice', 'BC obligatoire sur chaque facture')}</label>
        <label className="f">{tt('PO format (regular expression, optional)', 'Format du BC (expression régulière, facultatif)')}<input className="mono" value={f.poPattern ?? ''} onChange={e => setF({ ...f, poPattern: e.target.value || undefined })} placeholder="^WB-\d+$" /></label>
        <label className="f">{tt('Notes and payment terms', 'Notes et conditions de paiement')}<input value={f.notes ?? ''} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="Net 30" /></label>
        <div className="row"><button className="btn primary" type="submit">{tt('Save', 'Enregistrer')}</button><button className="btn ghost" type="button" onClick={onClose}>{tt('Cancel', 'Annuler')}</button></div>
      </form>}
    </Drawer>
  );
}

export function FleetDetail() {
  const { id } = useParams(); const { tt, lang, date } = useT(); const st = useStatus(); const nav = useNavigate();
  const s = useStore(x => x); const f = s.fleets.find(x => x.id === id);
  const [tab, setTab] = useState<'units' | 'jobs' | 'invoices' | 'account'>('units'); const [edit, setEdit] = useState<Fleet | null>(null);
  const fc = useMemo(() => tireForecasts(s).filter(x => s.units.find(u => u.id === x.unitId)?.fleetId === id), [s, id]);
  if (!f) return <Empty title={tt('Fleet not found', 'Flotte introuvable')} />;
  const units = s.units.filter(u => u.fleetId === f.id);
  const jobs = s.jobs.filter(j => j.fleetId === f.id);
  const invoices = jobs.filter(j => j.invoiceNo);
  const owing = invoices.filter(j => ['sent', 'overdue'].includes(invStatus(j) ?? '')).reduce((a, j) => a + jobTotal(j), 0);
  const due90 = fc.filter(x => x.due && Date.parse(x.due) < Date.now() + 90 * 864e5).length;
  return (
    <>
      <PageHeader crumbs={<Link className="crumb" to="/fleets"><ArrowLeft size={14} />{tt('Fleets', 'Flottes')}</Link>} title={f.name} sub={<>{f.apEmail} · {f.poRequired ? `${tt('PO required', 'BC obligatoire')}${f.notes ? ` (${f.notes})` : ''}` : tt('PO not required', 'BC non requis')}</>}
        actions={<><button className="btn" onClick={() => setEdit(f)}>{tt('Edit', 'Modifier')}</button><button className="btn primary" onClick={() => nav('/jobs?new=1')}><Plus size={16} />{tt('New job', 'Nouveau travail')}</button></>} />
      <div className="stats">
        <Stat label={tt('Units', 'Unités')} value={units.length} icon={<Truck size={18} />} />
        <Stat label={tt('Jobs, 12 weeks', 'Travaux, 12 sem.')} value={jobs.length} />
        <Stat label={tt('Owing', 'Dû')} value={money(owing, lang)} tone={owing ? 'warn' : 'good'} />
        <Stat label={tt('Tires due in 90 days', 'Pneus à remplacer d’ici 90 jours')} value={due90} tone={due90 ? 'info' : 'good'} sub={tt('from tread wear trend', "selon la tendance d'usure")} />
      </div>
      <Tabs value={tab} onChange={setTab} items={[['units', tt('Units', 'Unités'), units.length], ['jobs', tt('Jobs', 'Travaux'), jobs.length], ['invoices', tt('Invoices', 'Factures'), invoices.length], ['account', tt('Account', 'Compte')]]} />
      {tab === 'account' && <FleetAccount fleet={f} />}
      {tab === 'units' && <div className="unit-grid">{units.map(u => {
        const worst = Math.min(...Object.values(u.tires).map(t => t.tread32));
        return <button key={u.id} className="unit-card" onClick={() => nav(`/units/${u.id}`)}>
          <div className="row tight"><b>{u.number}</b><span className="muted small">{u.make} {u.year}</span><span style={{ marginLeft: 'auto' }}><Tread v={worst} /></span></div>
          <WheelDiagram config={u.config} tires={u.tires} compact />
        </button>;
      })}</div>}
      {tab === 'jobs' && <Card pad={false}><table className="t"><tbody>{jobs.slice(0, 80).map(j => <tr key={j.id} className="click" onClick={() => nav(`/jobs/${j.id}`)}><td className="mono">{j.number}</td><td><Pill k={j.status} /></td><td>{st(j.type)}</td><td>{j.unit}</td><td>{date(j.scheduledAt ?? j.createdAt)}</td><td className="num">{j.lines.length ? money(jobTotal(j), lang, 2) : '—'}</td></tr>)}</tbody></table></Card>}
      {tab === 'invoices' && <Card pad={false}><table className="t"><thead><tr><th>{tt('Invoice', 'Facture')}</th><th>{tt('Status', 'Statut')}</th><th>PO</th><th>{tt('Due', 'Échéance')}</th><th className="num">Total</th></tr></thead><tbody>{invoices.slice(0, 80).map(j => <tr key={j.id} className="click" onClick={() => nav(`/jobs/${j.id}/invoice`)}><td className="mono">{j.invoiceNo}</td><td><Pill k={invStatus(j) ?? 'draft'} /></td><td className="mono small">{j.po}</td><td>{date(j.dueAt)}</td><td className="num">{money(jobTotal(j), lang, 2)}</td></tr>)}</tbody></table></Card>}
      <FleetEditor fleet={edit} onClose={() => setEdit(null)} />
    </>
  );
}

export function UnitsPage() {
  const { tt } = useT(); const nav = useNavigate(); const s = useStore(x => x);
  const [q, setQ] = useState(''); const [fleetF, setFleetF] = useState('');
  const list = s.units.filter(u => (!fleetF || u.fleetId === fleetF) && (!q || `${u.number} ${u.make}`.toLowerCase().includes(q.toLowerCase())));
  const fleet = (id: string) => s.fleets.find(f => f.id === id)?.name ?? '';
  return (
    <>
      <PageHeader title={tt('Units & tires', 'Unités et pneus')} sub={tt('Every tractor and trailer you service, with the tire on each position and its tread history.', 'Chaque tracteur et remorque que vous entretenez, avec le pneu de chaque position et son historique d’usure.')} />
      <div className="filters"><SearchBox value={q} onChange={setQ} placeholder={tt('Unit number or make', 'Numéro ou marque')} /><select value={fleetF} onChange={e => setFleetF(e.target.value)}><option value="">{tt('All fleets', 'Toutes les flottes')}</option>{s.fleets.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>
      <Card pad={false}><div className="tscroll" tabIndex={0}><table className="t">
        <thead><tr><th>{tt('Unit', 'Unité')}</th><th>{tt('Fleet', 'Flotte')}</th><th>{tt('Make / year', 'Marque / année')}</th><th>{tt('Axles', 'Essieux')}</th><th>{tt('Lowest tread', 'Usure la plus basse')}</th><th className="num">{tt('Tires', 'Pneus')}</th></tr></thead>
        <tbody>{list.map(u => { const ts = Object.values(u.tires); const worst = Math.min(...ts.map(t => t.tread32)); return (
          <tr key={u.id} className="click" onClick={() => nav(`/units/${u.id}`)}><td><b>{u.number}</b></td><td>{fleet(u.fleetId)}</td><td>{u.make} · {u.year}</td><td className="small">{u.config.replace('_', ' ')}</td><td><Tread v={worst} /></td><td className="num">{ts.length}</td></tr>); })}</tbody>
      </table></div></Card>
    </>
  );
}

export function UnitDetail() {
  const { id } = useParams(); const { tt, lang, date } = useT(); const nav = useNavigate();
  const s = useStore(x => x); const u = s.units.find(x => x.id === id);
  const [sel, setSel] = useState<string | undefined>();
  if (!u) return <Empty title={tt('Unit not found', 'Unité introuvable')} />;
  const f = s.fleets.find(x => x.id === u.fleetId);
  const key = sel ?? posKey(positionsFor(u.config)[0]);
  const readings = u.readings.filter(r => r.posKey === key).sort((a, b) => a.at.localeCompare(b.at));
  const fc = wearForecast(readings);
  const jobs = s.jobs.filter(j => j.unitId === u.id || (j.fleetId === u.fleetId && j.unit === u.number));
  const torque = jobs.flatMap(j => j.torque.map(t => ({ j, t })));
  const tire = u.tires[key];
  return (
    <>
      <PageHeader crumbs={<Link className="crumb" to={`/fleets/${u.fleetId}`}><ArrowLeft size={14} />{f?.name}</Link>} title={`${tt('Unit', 'Unité')} ${u.number}`} sub={<>{u.make} · {u.year}{u.odometerKm ? ` · ${u.odometerKm.toLocaleString()} km` : ''} · {u.config.replace('_', ' ')}</>}
        actions={<button className="btn primary" onClick={() => nav('/jobs?new=1')}><Plus size={16} />{tt('New job for this unit', 'Nouveau travail pour cette unité')}</button>} />
      <div className="grid-job">
        <Card title={tt('Tires by position', 'Pneus par position')}><WheelDiagram config={u.config} tires={u.tires} selected={key} onSelect={k => setSel(k)} /><TreadLegend /></Card>
        <div className="col">
          <Card title={`${key} · ${tire?.size ?? ''}`}>
            <div className="meta-row"><span><b>{tt('Brand', 'Marque')}</b>{tire?.brand}</span><span><b>{tt('Tread', 'Usure')}</b><Tread v={tire?.tread32} /></span><span><b>PSI</b>{tire?.psi}</span><span><b>{tt('Installed', 'Posé')}</b>{date(tire?.installedAt, { dateStyle: 'medium' })}</span>
              <span><b>{tt('Wear', 'Usure')}</b>{fc.ratePer30d ? `${fc.ratePer30d}/32 ${tt('per month', 'par mois')}` : '—'}</span><span><b>{tt('Replace by', 'Remplacer avant')}</b>{fc.dueDate ? date(fc.dueDate, { dateStyle: 'medium' }) : '—'}</span></div>
            <div style={{ height: 200, marginTop: 10 }}>
              <ResponsiveContainer><LineChart data={readings.map(r => ({ d: r.at.slice(5, 10), t: r.tread32 }))} margin={{ top: 8, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5de" /><XAxis dataKey="d" tick={{ fontSize: 11 }} /><YAxis domain={[0, 32]} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${v}/32`} /><ReferenceLine y={4} stroke="#d9461e" strokeDasharray="4 4" label={{ value: '4/32', fontSize: 10, fill: '#d9461e' }} />
                <Line dataKey="t" stroke="#14181b" strokeWidth={2} dot={{ r: 3 }} name={tt('Tread', 'Usure')} />
              </LineChart></ResponsiveContainer>
            </div>
          </Card>
          <Card title={tt('Service and torque history', 'Historique des travaux et du couple')} pad={false}>
            <table className="t"><tbody>{torque.slice(0, 12).map(({ j, t }, i) => <tr key={i} className="click" onClick={() => nav(`/jobs/${j.id}`)}><td>{date(t.recordedAt, { dateStyle: 'medium' })}</td><td>#{j.number}</td><td>{posKey(t.position)}</td><td className="num">{t.valueFtLb} ft-lb</td><td>{t.retorqueConfirmedAt ? <Pill k="credited">{tt('Re-torqued', 'Resserré')}</Pill> : <Pill k="high">{tt('Re-torque open', 'Resserrage ouvert')}</Pill>}</td></tr>)}</tbody></table>
            {!torque.length && <p className="muted" style={{ padding: 16 }}>{tt('No torque records yet.', 'Aucun registre de couple.')}</p>}
          </Card>
        </div>
      </div>
      <p className="muted small">{tt(`${money(jobs.reduce((a, j) => a + (j.lines.length ? jobTotal(j) : 0), 0), lang)} billed on this unit in the last 12 weeks.`, `${money(jobs.reduce((a, j) => a + (j.lines.length ? jobTotal(j) : 0), 0), lang)} facturés pour cette unité depuis 12 semaines.`)}</p>
    </>
  );
}
