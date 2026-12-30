// Fleet portal: what a fleet customer sees when it logs in. Read and approve only its own records.
import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Truck, ClipboardCheck, DollarSign, Gauge, Check, X, Send, ArrowLeft, Printer, Siren } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { totals, lineTotal } from '../domain/invoice';
import { invStatus, jobTotal, jobSubtotal, money } from '../data/selectors';
import { positionsFor, posKey, wearForecast } from '../domain/fleet';
import { Card, PageHeader, Pill, Stat, Empty, Tread, Tabs } from './kit';
import { WheelDiagram, TreadLegend } from './WheelDiagram';
import { QuotePill } from './Quotes';

function usePortal() {
  const s = useStore(x => x);
  const fleet = s.fleets.find(f => f.id === s.portalFleetId) ?? s.fleets[0];
  const units = s.units.filter(u => u.fleetId === fleet?.id);
  const jobs = s.jobs.filter(j => j.fleetId === fleet?.id);
  const quotes = s.quotes.filter(q => q.fleetId === fleet?.id && q.status !== 'draft');
  return { s, fleet, units, jobs, quotes };
}

const lowest = (u: { tires: Record<string, { tread32: number } | undefined> }) => Math.min(...Object.values(u.tires).map(t => t?.tread32 ?? 99));

export function PortalHome() {
  const { tt, lang, date, ago } = useT(); const st = useStatus(); const nav = useNavigate();
  const { s, fleet, units, jobs, quotes } = usePortal();
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const spend = jobs.filter(j => j.approvedAt && Date.parse(j.approvedAt) >= monthStart.getTime()).reduce((a, j) => a + jobSubtotal(j), 0);
  const open = jobs.filter(j => ['new', 'dispatched', 'recorded', 'review'].includes(j.status));
  const waiting = quotes.filter(q => q.status === 'sent');
  const km = units.reduce((a, u) => a + (u.odometerKm ?? 0), 0);
  const allSpend = jobs.filter(j => j.approvedAt).reduce((a, j) => a + jobSubtotal(j), 0);
  const attention = [...units].sort((a, b) => lowest(a) - lowest(b)).slice(0, 6);
  if (!fleet) return <Empty title={tt('No fleet', 'Aucune flotte')} />;
  return (
    <>
      <PageHeader title={fleet.name} sub={tt(`${units.length} units · serviced by ${s.company?.name}`, `${units.length} unités · entretenues par ${s.company?.name}`)}
        actions={<button className="btn primary" onClick={() => nav('/request')}><Siren size={16} />{tt('Request service', 'Demander un service')}</button>} />
      {waiting.length > 0 && <div className="banner warn click" onClick={() => nav('/approvals')}><ClipboardCheck size={16} />{tt(`${waiting.length} quote(s) waiting for your approval · ${money(waiting.reduce((a, q) => a + totals(q).totalCents, 0), lang, 2)}`, `${waiting.length} devis en attente de votre approbation · ${money(waiting.reduce((a, q) => a + totals(q).totalCents, 0), lang, 2)}`)}</div>}
      <div className="stats">
        <Stat label={tt('Open service jobs', 'Travaux en cours')} value={open.length} icon={<Truck size={18} />} sub={open.filter(j => j.priority === 'urgent').length ? tt(`${open.filter(j => j.priority === 'urgent').length} road call(s) in progress`, `${open.filter(j => j.priority === 'urgent').length} appel(s) en cours`) : tt('no units down', 'aucune unité immobilisée')} />
        <Stat label={tt('Waiting for your approval', 'En attente de votre approbation')} value={waiting.length} tone={waiting.length ? 'warn' : undefined} icon={<ClipboardCheck size={18} />} onClick={() => nav('/approvals')} />
        <Stat label={tt('Tire spend this month', 'Dépenses pneus ce mois-ci')} value={money(spend, lang)} icon={<DollarSign size={18} />} onClick={() => nav('/billing')} />
        <Stat label={tt('Tire cost per 1,000 km', 'Coût pneus par 1 000 km')} value={km ? money(Math.round(allSpend / (km / 1000)), lang, 2) : '—'} icon={<Gauge size={18} />} sub={tt('all service to date ÷ fleet odometer', 'tout le service ÷ odomètre de la flotte')} />
      </div>
      <div className="grid-dash2">
        <Card title={tt('Units needing attention', 'Unités à surveiller')} actions={<Link className="link" to="/units">{tt('All units', 'Toutes les unités')}</Link>} pad={false}>
          <table className="t"><thead><tr><th>{tt('Unit', 'Unité')}</th><th>{tt('Vehicle', 'Véhicule')}</th><th className="num">{tt('Lowest tread', 'Usure min.')}</th><th>{tt('Replace by', 'Remplacer avant')}</th></tr></thead>
            <tbody>{attention.map(u => { const due = Object.keys(u.tires).map(k => wearForecast(u.readings.filter(r => r.posKey === k)).dueDate).filter(Boolean).sort()[0]; return (
              <tr key={u.id} className="click" onClick={() => nav(`/units/${u.id}`)}><td><b>{u.number}</b></td><td>{u.make} {u.year}</td><td className="num"><Tread v={lowest(u)} /></td><td>{due ? date(due) : '—'}</td></tr>); })}</tbody></table>
        </Card>
        <Card title={tt('Service in progress', 'Service en cours')}>
          {!open.length ? <p className="muted">{tt('Nothing open right now.', 'Rien en cours.')}</p> : <ul className="list">{open.slice(0, 6).map(j => <li key={j.id}><div><b>{st(j.type)} · {tt('Unit', 'Unité')} {j.unit || '—'}</b><div className="muted small">{j.location} · {ago(j.createdAt)}</div></div><Pill k={j.status} /></li>)}</ul>}
        </Card>
      </div>
    </>
  );
}

export function PortalUnits() {
  const { tt, date } = useT(); const nav = useNavigate(); const { units } = usePortal();
  const [q, setQ] = useState('');
  const list = units.filter(u => `${u.number} ${u.make}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => lowest(a) - lowest(b));
  return (
    <>
      <PageHeader title={tt('Units and tires', 'Unités et pneus')} sub={tt('Every tire position, tread history and torque record, updated by the technicians on site.', 'Chaque position, historique d’usure et registre de couple, mis à jour par les techniciens.')} />
      <Card pad={false}>
        <div className="tbar"><input className="search-in" placeholder={tt('Search unit…', 'Rechercher une unité…')} value={q} onChange={e => setQ(e.target.value)} /></div>
        <table className="t"><thead><tr><th>{tt('Unit', 'Unité')}</th><th>{tt('Type', 'Type')}</th><th>{tt('Vehicle', 'Véhicule')}</th><th className="num">{tt('Odometer', 'Odomètre')}</th><th className="num">{tt('Lowest tread', 'Usure min.')}</th><th>{tt('Last reading', 'Dernière lecture')}</th></tr></thead>
          <tbody>{list.map(u => <tr key={u.id} className="click" onClick={() => nav(`/units/${u.id}`)}><td><b>{u.number}</b></td><td>{u.kind}</td><td>{u.make} {u.year}</td><td className="num">{u.odometerKm ? `${u.odometerKm.toLocaleString()} km` : '—'}</td><td className="num"><Tread v={lowest(u)} /></td><td>{date(u.readings.map(r => r.at).sort().pop())}</td></tr>)}</tbody></table>
      </Card>
    </>
  );
}

export function PortalUnit() {
  const { id } = useParams(); const { tt, lang, date } = useT(); const st = useStatus();
  const s = useStore(x => x); const u = s.units.find(x => x.id === id && x.fleetId === s.portalFleetId);
  const [sel, setSel] = useState<string>();
  if (!u) return <Empty title={tt('Unit not found', 'Unité introuvable')}><Link to="/units">{tt('Back', 'Retour')}</Link></Empty>;
  const key = sel ?? posKey(positionsFor(u.config)[0]);
  const fc = wearForecast(u.readings.filter(r => r.posKey === key));
  const jobs = s.jobs.filter(j => j.unitId === u.id || (j.fleetId === u.fleetId && j.unit === u.number)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <PageHeader crumbs={<Link className="crumb" to="/units"><ArrowLeft size={14} />{tt('Units', 'Unités')}</Link>} title={`${tt('Unit', 'Unité')} ${u.number}`} sub={`${u.make ?? ''} ${u.year ?? ''}${u.odometerKm ? ` · ${u.odometerKm.toLocaleString()} km` : ''}`} />
      <div className="grid-job">
        <Card title={tt('Tires by position', 'Pneus par position')}><WheelDiagram config={u.config} tires={u.tires} selected={key} onSelect={k => setSel(k)} /><TreadLegend />
          <div className="pos-card"><b>{key}</b> · {u.tires[key]?.size} {u.tires[key]?.brand} · <Tread v={u.tires[key]?.tread32} />{fc.ratePer30d ? ` · ${tt('wears', 'use')} ${fc.ratePer30d}/32 ${tt('per month', 'par mois')}` : ''}{fc.dueDate ? ` · ${tt('replace by', 'remplacer avant')} ${date(fc.dueDate)}` : ''}</div></Card>
        <Card title={tt('Service history', 'Historique de service')} pad={false}>
          {!jobs.length ? <p className="muted" style={{ padding: 14 }}>{tt('No service yet.', 'Aucun service.')}</p> : <table className="t"><thead><tr><th>{tt('Date', 'Date')}</th><th>{tt('Work', 'Travail')}</th><th>{tt('Torque', 'Couple')}</th><th className="num">{tt('Amount', 'Montant')}</th></tr></thead>
            <tbody>{jobs.slice(0, 12).map(j => <tr key={j.id}><td>{date(j.createdAt)}</td><td>{st(j.type)}{j.description ? ` · ${j.description}` : ''}</td><td>{j.torque.length ? j.torque.map(t => `${t.valueFtLb}`).join(', ') + ' ft-lb' : '—'}</td><td className="num">{j.lines.length ? money(jobTotal(j), lang, 2) : '—'}</td></tr>)}</tbody></table>}
        </Card>
      </div>
    </>
  );
}

export function PortalApprovals() {
  const { tt, lang, date } = useT(); const { quotes, fleet } = usePortal();
  const [tab, setTab] = useState<'waiting' | 'done'>('waiting');
  const [note, setNote] = useState<Record<string, string>>({});
  const list = quotes.filter(q => (tab === 'waiting' ? q.status === 'sent' : q.status !== 'sent'));
  return (
    <>
      <PageHeader title={tt('Approvals', 'Approbations')} sub={tt('Quotes from your tire service. Approve to book the work; nothing is done or billed without your OK.', 'Devis de votre service de pneus. Approuvez pour réserver; rien n’est fait ni facturé sans votre accord.')} />
      <Tabs value={tab} onChange={setTab} items={[['waiting', tt('Waiting for you', 'En attente'), quotes.filter(q => q.status === 'sent').length], ['done', tt('Decided', 'Décidés')]]} />
      {!list.length && <Empty icon={<ClipboardCheck size={28} />} title={tab === 'waiting' ? tt('Nothing to approve', 'Rien à approuver') : tt('No decisions yet', 'Aucune décision')} />}
      <div className="stack">{list.map(q => { const t = totals(q); return (
        <Card key={q.id} title={<span className="row tight">Q-{q.number} · {q.title}<QuotePill q={q} /></span>}>
          <div className="muted small">{q.unit ? `${tt('Unit', 'Unité')} ${q.unit} · ` : ''}{tt('sent', 'envoyé')} {date(q.sentAt)}{q.po ? ` · PO ${q.po}` : ''}</div>
          <table className="t compact" style={{ marginTop: 8 }}><tbody>{q.lines.map(l => <tr key={l.id}><td>{l.description}</td><td className="num">{l.qty}</td><td className="num">{money(lineTotal(l.qty, l.unitPriceCents), lang, 2)}</td></tr>)}</tbody></table>
          <div className="totals"><span>{tt('Subtotal', 'Sous-total')}</span><b>{money(t.subtotalCents, lang, 2)}</b>{t.taxes.map(x => <Fragment key={x.code}><span>{x.label}</span><b>{money(x.amountCents, lang, 2)}</b></Fragment>)}<span className="g">Total</span><b className="g">{money(t.totalCents, lang, 2)}</b></div>
          {q.status === 'sent' ? <div className="row" style={{ marginTop: 10 }}>
            <input placeholder={tt('Note or question (optional)', 'Note ou question (facultatif)')} value={note[q.id] ?? ''} onChange={e => setNote({ ...note, [q.id]: e.target.value })} style={{ flex: 1, minWidth: 200 }} />
            <button className="btn primary" onClick={() => actions.decideQuote(q.id, true, note[q.id])}><Check size={16} />{tt('Approve', 'Approuver')}</button>
            <button className="btn" onClick={() => actions.decideQuote(q.id, false, note[q.id])}><X size={16} />{tt('Decline', 'Refuser')}</button>
          </div> : <p className="muted small">{q.decidedBy} · {date(q.decidedAt)}{q.decisionNote ? ` · “${q.decisionNote}”` : ''}</p>}
        </Card>); })}</div>
      {!fleet && null}
    </>
  );
}

export function PortalRequest() {
  const { tt } = useT(); const { fleet, units } = usePortal(); const nav = useNavigate();
  const [unit, setUnit] = useState(''); const [type, setType] = useState<'road_call' | 'yard_check' | 'shop'>('road_call');
  const [loc, setLoc] = useState(''); const [po, setPo] = useState(''); const [text, setText] = useState(''); const [done, setDone] = useState(false);
  if (!fleet) return null;
  if (done) return <Card><h2>{tt('Request sent', 'Demande envoyée')}</h2><p className="muted">{tt('The shop sees it in its inbox right away and turns it into a job. You will see the job under Dashboard.', 'Le service la voit immédiatement et la transforme en travail. Vous la verrez au tableau de bord.')}</p><button className="btn" onClick={() => nav('/')}>{tt('Back to dashboard', 'Retour au tableau de bord')}</button></Card>;
  return (
    <>
      <PageHeader title={tt('Request service', 'Demander un service')} sub={tt('Road call, yard check or shop visit. For a unit down on the road, also call the shop.', 'Appel de service, vérification en cour ou visite. Pour une unité immobilisée, appelez aussi le service.')} />
      <Card>
        <form className="stack" style={{ maxWidth: 620 }} onSubmit={e => { e.preventDefault(); actions.addRequest({ channel: 'portal', from: `${fleet.name} (portal)`, fleetId: fleet.id, text: text || `${type} request`, guess: { unit: unit || undefined, po: po || undefined, location: loc || undefined, type } }); setDone(true); }}>
          <div className="seg big">{(['road_call', 'yard_check', 'shop'] as const).map(t => <button type="button" key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>{{ road_call: tt('Road call', 'Appel de service'), yard_check: tt('Yard check', 'Vérification en cour'), shop: tt('Shop visit', 'Visite atelier') }[t]}</button>)}</div>
          <div className="grid2">
            <label className="f">{tt('Unit', 'Unité')}<select value={unit} onChange={e => setUnit(e.target.value)}><option value="">—</option>{units.map(u => <option key={u.id} value={u.number}>{u.number} · {u.make}</option>)}</select></label>
            <label className="f">PO{fleet.poRequired ? ' *' : ''}<input required={fleet.poRequired} value={po} onChange={e => setPo(e.target.value)} placeholder={fleet.notes} /></label>
          </div>
          <label className="f">{tt('Where is it?', 'Où est-elle ?')}<input required={type === 'road_call'} value={loc} onChange={e => setLoc(e.target.value)} placeholder={tt('Highway, km marker or yard address', 'Autoroute, borne km ou adresse')} /></label>
          <label className="f">{tt('What is wrong?', 'Quel est le problème ?')}<textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder={tt('e.g. steer tire flat, driver on the shoulder', 'ex. pneu directeur à plat, chauffeur sur l’accotement')} /></label>
          <button className="btn primary" type="submit"><Send size={16} />{tt('Send request', 'Envoyer la demande')}</button>
        </form>
      </Card>
    </>
  );
}

export function PortalBilling() {
  const { tt, lang, date } = useT(); const nav = useNavigate(); const { jobs } = usePortal();
  const inv = useMemo(() => jobs.filter(j => j.invoiceNo && j.sentAt).sort((a, b) => (b.sentAt ?? '').localeCompare(a.sentAt ?? '')), [jobs]);
  const due = inv.filter(j => !j.paidAt).reduce((a, j) => a + jobTotal(j), 0);
  return (
    <>
      <PageHeader title={tt('Invoices', 'Factures')} sub={tt('Every invoice with its work order, torque record and signature.', 'Chaque facture avec bon de travail, registre de couple et signature.')} />
      <div className="stats"><div className="stat"><div className="stat-l">{tt('Balance due', 'Solde dû')}</div><div className="stat-v">{money(due, lang, 2)}</div></div>
        <div className="stat"><div className="stat-l">{tt('Overdue', 'En retard')}</div><div className="stat-v">{inv.filter(j => invStatus(j) === 'overdue').length}</div></div></div>
      <Card pad={false}><div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Invoice', 'Facture')}</th><th>{tt('Date', 'Date')}</th><th>{tt('Unit', 'Unité')}</th><th>PO</th><th>{tt('Due', 'Échéance')}</th><th>{tt('Status', 'Statut')}</th><th className="num">Total</th><th /></tr></thead>
        <tbody>{inv.map(j => <tr key={j.id}><td className="mono">{j.invoiceNo}</td><td>{date(j.sentAt)}</td><td>{j.unit}</td><td className="mono">{j.po || '—'}</td><td>{date(j.dueAt)}</td><td><Pill k={invStatus(j) ?? 'sent'} /></td><td className="num">{money(jobTotal(j), lang, 2)}</td><td className="row tight">{j.payUrl && !j.paidAt && <a className="btn sm primary" href={j.payUrl} target="_blank" rel="noreferrer">{tt('Pay by card', 'Payer par carte')}</a>}<button className="btn sm ghost" onClick={() => nav(`/jobs/${j.id}/invoice`)}><Printer size={14} />{tt('View', 'Voir')}</button></td></tr>)}</tbody></table></div></Card>
    </>
  );
}
