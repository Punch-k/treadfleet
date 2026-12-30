// Fleet management: asset lifecycle, drivers and safety, fuel and expenses (with IFTA summary), purchasing,
// fleet analytics and integrations. Office sees every fleet; a fleet customer sees only its own in the portal.
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Upload, AlertTriangle, PackagePlus, PackageCheck, Plug, CheckCircle2, CircleDashed, Plus } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar as RBar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { jobSubtotal, money } from '../data/selectors';
import { pmDue } from '../data/seed2';
import { uid } from '../domain/lines';
import type { Driver } from '../domain/fleet';
import { Card, PageHeader, Pill, Tabs, Empty, Drawer, Bar, Stat } from './kit';
import { VendorsCard, NewPoButton, PoActions } from './Vendors';
import { HOSTED } from '../backend/supabase';

const csv = (name: string, rows: Array<Array<string | number>>) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' })); a.download = name; a.click(); };
const DAY = 864e5;

function useScope() {
  const s = useStore(x => x); const portal = s.role === 'fleet';
  const [fleetF, setFleetF] = useState('');
  const fid = portal ? s.portalFleetId ?? '' : fleetF;
  const picker = portal ? null : <select value={fleetF} onChange={e => setFleetF(e.target.value)} style={{ width: 'auto' }}><option value="">All fleets</option>{s.fleets.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select>;
  return { s, portal, fid, picker, inScope: (fleetId?: string) => !fid || fleetId === fid };
}

// ---------------- assets ----------------
export function AssetsPage() {
  const { tt, lang, date } = useT(); const { s, picker, inScope } = useScope();
  const units = s.units.filter(u => inScope(u.fleetId));
  const now = Date.now();
  const book = (u: typeof units[number]) => { if (!u.purchaseCents || !u.acquiredAt || !u.disposeAt) return undefined; const a = Date.parse(u.acquiredAt), d = Date.parse(u.disposeAt); const f = Math.min(1, Math.max(0, (now - a) / (d - a))); return Math.round(u.purchaseCents * (1 - 0.8 * f)); };
  const regSoon = units.filter(u => u.regExpires && Date.parse(u.regExpires) - now < 30 * DAY);
  const dueDispose = units.filter(u => u.disposeAt && Date.parse(u.disposeAt) - now < 365 * DAY);
  const total = units.reduce((a, u) => a + (book(u) ?? 0), 0);
  return (
    <>
      <PageHeader title={tt('Assets', 'Actifs')} sub={tt('Every truck and trailer from acquisition to disposal: registration, warranty, depreciation and documents.', 'Chaque unité de l’acquisition à la disposition : immatriculation, garantie, amortissement, documents.')}
        actions={<button className="btn" onClick={() => csv('assets.csv', [['Unit', 'Fleet', 'VIN', 'Plate', 'Registration expires', 'Acquired', 'Purchase', 'Book value', 'Warranty until', 'Planned disposal'], ...units.map(u => [u.number, s.fleets.find(f => f.id === u.fleetId)?.name ?? '', u.vin ?? '', u.plate ?? '', u.regExpires ?? '', u.acquiredAt ?? '', (u.purchaseCents ?? 0) / 100, (book(u) ?? 0) / 100, u.warrantyUntil ?? '', u.disposeAt ?? ''])])}><Download size={16} />CSV</button>} />
      <div className="stats">
        <Stat label={tt('Units', 'Unités')} value={units.length} />
        <Stat label={tt('Book value (straight line)', 'Valeur comptable')} value={money(total, lang)} />
        <Stat label={tt('Registration expiring in 30 days', 'Immatriculation sous 30 jours')} value={regSoon.length} tone={regSoon.length ? 'warn' : 'good'} />
        <Stat label={tt('Planned for disposal within a year', 'À remplacer d’ici un an')} value={dueDispose.length} />
      </div>
      <Card pad={false}>
        <div className="tbar">{picker}<span className="muted small">{tt('Depreciation: straight line to 20% residual at the planned disposal date.', 'Amortissement linéaire jusqu’à 20 % à la date prévue.')}</span></div>
        <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Unit', 'Unité')}</th><th>{tt('Fleet', 'Flotte')}</th><th>VIN</th><th>{tt('Plate', 'Plaque')}</th><th>{tt('Registration', 'Immatriculation')}</th><th>{tt('Warranty', 'Garantie')}</th><th className="num">{tt('Purchase', 'Achat')}</th><th className="num">{tt('Book value', 'Valeur')}</th><th>{tt('Disposal', 'Disposition')}</th><th>{tt('Docs', 'Docs')}</th></tr></thead>
          <tbody>{units.map(u => { const reg = u.regExpires ? Date.parse(u.regExpires) - now : Infinity; return <tr key={u.id}>
            <td><Link to={`/units/${u.id}`}><b>{u.number}</b></Link><div className="muted small">{u.make} {u.year}</div></td><td>{s.fleets.find(f => f.id === u.fleetId)?.name}</td><td className="mono">{u.vin}</td><td className="mono">{u.plate}</td>
            <td>{reg < 0 ? <Pill tone="red">{tt('expired', 'expirée')} {date(u.regExpires)}</Pill> : reg < 30 * DAY ? <Pill tone="amber">{date(u.regExpires)}</Pill> : date(u.regExpires)}</td>
            <td>{u.warrantyUntil && Date.parse(u.warrantyUntil) > now ? <Pill tone="green">{date(u.warrantyUntil)}</Pill> : <span className="muted">{tt('expired', 'expirée')}</span>}</td>
            <td className="num">{money(u.purchaseCents ?? 0, lang)}</td><td className="num">{money(book(u) ?? 0, lang)}</td><td>{date(u.disposeAt)}</td><td>{u.docs?.length ?? 0}</td></tr>; })}</tbody></table></div>
      </Card>
    </>
  );
}

// ---------------- drivers & safety ----------------
const EVT: Record<Driver['events'][number]['kind'], [string, string]> = { hard_brake: ['Hard braking', 'Freinage brusque'], speeding: ['Speeding', 'Excès de vitesse'], idling: ['Excess idling', 'Ralenti excessif'], harsh_corner: ['Harsh cornering', 'Virage brusque'] };
export function DriversPage() {
  const { tt, lang, date } = useT(); const { s, picker, inScope } = useScope();
  const [sel, setSel] = useState<Driver>(); const [inc, setInc] = useState('');
  const list = s.drivers.filter(d => inScope(d.fleetId)).sort((a, b) => a.score - b.score);
  const open = list.flatMap(d => d.incidents).filter(i => i.claimStatus !== 'closed');
  const avg = list.length ? Math.round(list.reduce((a, d) => a + d.score, 0) / list.length) : 0;
  const tone = (n: number) => (n >= 85 ? 'green' : n >= 70 ? 'amber' : 'red');
  return (
    <>
      <PageHeader title={tt('Drivers and safety', 'Chauffeurs et sécurité')} sub={tt('Driver assignments, safety scores from telematics events, licences and incident claims.', 'Affectations, scores de sécurité, permis et réclamations.')} />
      <div className="stats">
        <Stat label={tt('Drivers', 'Chauffeurs')} value={list.length} />
        <Stat label={tt('Average safety score', 'Score moyen')} value={avg} tone={avg >= 85 ? 'good' : 'warn'} />
        <Stat label={tt('Events, last 30 days', 'Événements, 30 jours')} value={list.reduce((a, d) => a + d.events.length, 0)} />
        <Stat label={tt('Open incidents and claims', 'Incidents ouverts')} value={open.length} tone={open.length ? 'warn' : 'good'} />
      </div>
      <Card pad={false}>
        <div className="tbar">{picker}<span className="muted small">{tt('Score = 100 minus 4 per event (hard braking, speeding, idling, cornering) in the last 30 days. Events come from the connected telematics provider; dashcam clips attach when a camera is connected.', 'Score = 100 moins 4 par événement sur 30 jours.')}</span></div>
        <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Driver', 'Chauffeur')}</th><th>{tt('Fleet', 'Flotte')}</th><th>{tt('Unit', 'Unité')}</th><th style={{ width: 160 }}>{tt('Score', 'Score')}</th>{Object.values(EVT).map(([en, fr]) => <th key={en} className="num">{tt(en, fr)}</th>)}<th>{tt('Licence', 'Permis')}</th><th>{tt('Incidents', 'Incidents')}</th></tr></thead>
          <tbody>{list.map(d => { const u = s.units.find(x => x.driverId === d.id); const exp = d.licenceExpires && Date.parse(d.licenceExpires) < Date.now() + 60 * DAY; return <tr key={d.id} className="click" onClick={() => setSel(d)}>
            <td><b>{d.name}</b><div className="muted small">{d.phone}</div></td><td>{s.fleets.find(f => f.id === d.fleetId)?.name}</td><td>{u?.number ?? '—'}</td>
            <td><div className="row tight"><b style={{ width: 26 }}>{d.score}</b><Bar value={d.score} max={100} tone={tone(d.score)} /></div></td>
            {(Object.keys(EVT) as Array<keyof typeof EVT>).map(k => <td key={k} className="num">{d.events.filter(e => e.kind === k).length || <span className="muted">0</span>}</td>)}
            <td>{d.licenceClass} · {exp ? <Pill tone="amber">{date(d.licenceExpires)}</Pill> : date(d.licenceExpires)}</td><td>{d.incidents.length ? <Pill tone={d.incidents.some(i => i.claimStatus !== 'closed') ? 'amber' : 'grey'}>{d.incidents.length}</Pill> : '—'}</td></tr>; })}</tbody></table></div>
      </Card>
      <Drawer open={!!sel} onClose={() => setSel(undefined)} title={sel?.name ?? ''}>
        {sel && <div className="stack">
          <div className="kv"><span>{tt('Fleet', 'Flotte')}</span><b>{s.fleets.find(f => f.id === sel.fleetId)?.name}</b><span>{tt('Score', 'Score')}</span><b>{sel.score}</b><span>{tt('Licence', 'Permis')}</span><b>{sel.licenceClass} · {date(sel.licenceExpires)}</b></div>
          <h3>{tt('Events, last 30 days', 'Événements, 30 jours')}</h3>
          {sel.events.length ? <table className="t compact"><tbody>{[...sel.events].sort((a, b) => b.at.localeCompare(a.at)).map((e, i) => <tr key={i}><td>{date(e.at)}</td><td>{tt(...EVT[e.kind])}</td><td>{s.units.find(u => u.id === e.unitId)?.number}</td><td className="muted small">{tt('no dashcam connected', 'aucune caméra')}</td></tr>)}</tbody></table> : <p className="muted">{tt('No events.', 'Aucun événement.')}</p>}
          <h3>{tt('Incidents and claims', 'Incidents et réclamations')}</h3>
          {sel.incidents.map(i => <div key={i.id} className="pos-card"><b>{date(i.at)}</b> · {i.summary}<div className="row tight" style={{ marginTop: 6 }}><select value={i.claimStatus} onChange={e => { const d = { ...sel, incidents: sel.incidents.map(x => (x.id === i.id ? { ...x, claimStatus: e.target.value as 'open' } : x)) }; actions.upsertDriver(d); setSel(d); }} style={{ width: 'auto' }}><option value="open">{tt('Open', 'Ouvert')}</option><option value="filed">{tt('Claim filed', 'Réclamation déposée')}</option><option value="closed">{tt('Closed', 'Fermé')}</option></select>{i.costCents ? <span className="muted small">{money(i.costCents, lang)}</span> : null}</div></div>)}
          <form className="row" onSubmit={e => { e.preventDefault(); if (!inc.trim()) return; const d = { ...sel, incidents: [{ id: uid('in'), at: new Date().toISOString(), summary: inc.trim(), claimStatus: 'open' as const }, ...sel.incidents] }; actions.upsertDriver(d); setSel(d); setInc(''); }}>
            <input placeholder={tt('Log an incident…', 'Consigner un incident…')} value={inc} onChange={e => setInc(e.target.value)} style={{ flex: 1 }} /><button className="btn sm"><Plus size={14} />{tt('Add', 'Ajouter')}</button></form>
        </div>}
      </Drawer>
    </>
  );
}

// ---------------- fuel & expenses ----------------
export function FuelPage() {
  const { tt, lang, date } = useT(); const { s, picker, inScope, fid } = useScope();
  const [tab, setTab] = useState<'economy' | 'flags' | 'all' | 'ifta'>('economy'); const file = useRef<HTMLInputElement>(null); const [msg, setMsg] = useState('');
  const fuel = s.fuel.filter(f => inScope(f.fleetId));
  const byUnit = useMemo(() => s.units.filter(u => inScope(u.fleetId) && u.kind !== 'trailer').map(u => {
    const e = fuel.filter(f => f.unitId === u.id).sort((a, b) => a.at.localeCompare(b.at)); if (e.length < 2) return undefined;
    const kmRun = e[e.length - 1].odometerKm - e[0].odometerKm; const litres = e.slice(1).reduce((a, x) => a + x.litres, 0); const cents = e.reduce((a, x) => a + x.cents, 0);
    const tire = s.jobs.filter(j => j.approvedAt && (j.unitId === u.id) && Date.parse(j.approvedAt) > Date.now() - 30 * DAY).reduce((a, j) => a + jobSubtotal(j), 0);
    return { u, kmRun, l100: kmRun ? (litres / kmRun) * 100 : 0, cents, tire, cpk: kmRun ? (cents + tire) / kmRun : 0 };
  }).filter(Boolean) as Array<{ u: typeof s.units[number]; kmRun: number; l100: number; cents: number; tire: number; cpk: number }>, [s.units, fuel, s.jobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const spend = fuel.reduce((a, f) => a + f.cents, 0), litres = fuel.reduce((a, f) => a + f.litres, 0), kmAll = byUnit.reduce((a, x) => a + x.kmRun, 0);
  const flags = fuel.filter(f => f.flag);
  const importCsv = async (f: File) => {
    const rows = (await f.text()).split(/\r?\n/).slice(1).map(r => r.split(',').map(c => c.trim().replace(/^"|"$/g, ''))).filter(r => r.length >= 5);
    const out = rows.map(([d, unit, l, amt, odo, vendor]) => { const u = s.units.find(x => x.number === unit && (!fid || x.fleetId === fid)); return u ? { fleetId: u.fleetId, unitId: u.id, at: new Date(d).toISOString(), litres: +l, cents: Math.round(+amt * 100), odometerKm: +odo, vendor: vendor ?? '', flag: +l > 800 ? 'Litres exceed tank capacity' : undefined } : undefined; }).filter(Boolean) as Array<Omit<typeof fuel[number], 'id'>>;
    actions.addFuelBatch(out); setMsg(tt(`Imported ${out.length} of ${rows.length} rows`, `${out.length} sur ${rows.length} lignes importées`));
  };
  return (
    <>
      <PageHeader title={tt('Fuel and costs', 'Carburant et coûts')} sub={tt('Fuel-card transactions, fuel economy, fraud flags and total cost per km (fuel + tires and service).', 'Transactions de cartes, consommation, alertes de fraude et coût total par km.')}
        actions={<><button className="btn" onClick={() => file.current?.click()}><Upload size={16} />{tt('Import fuel-card CSV', 'Importer un CSV')}</button><input ref={file} type="file" accept=".csv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ''; }} /></>} />
      {msg && <div className="banner good">{msg}</div>}
      <div className="stats">
        <Stat label={tt('Fuel spend, 30 days', 'Carburant, 30 jours')} value={money(spend, lang)} />
        <Stat label={tt('Litres', 'Litres')} value={litres.toLocaleString()} />
        <Stat label={tt('Fleet average', 'Moyenne')} value={kmAll ? `${((litres / kmAll) * 100).toFixed(1)} L/100 km` : '—'} />
        <Stat label={tt('Flagged transactions', 'Transactions signalées')} value={flags.length} tone={flags.length ? 'bad' : 'good'} onClick={() => setTab('flags')} />
      </div>
      <Card pad={false}>
        <Tabs value={tab} onChange={setTab} items={[['economy', tt('Economy and cost per km', 'Consommation et coût/km')], ['flags', tt('Flags', 'Alertes'), flags.length], ['all', tt('Transactions', 'Transactions'), fuel.length], ['ifta', tt('IFTA summary', 'Sommaire IFTA')]]} />
        <div className="tbar">{picker}<span className="muted small">{tt('CSV columns: date, unit, litres, amount, odometer, vendor. Direct card feeds (WEX, Comdata, Fleetcor) under Integrations.', 'Colonnes : date, unité, litres, montant, odomètre, fournisseur.')}</span></div>
        {tab === 'economy' && <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Unit', 'Unité')}</th><th>{tt('Fleet', 'Flotte')}</th><th className="num">km</th><th className="num">L/100 km</th><th className="num">{tt('Fuel', 'Carburant')}</th><th className="num">{tt('Tires and service', 'Pneus et service')}</th><th className="num">{tt('Cost per km', 'Coût/km')}</th></tr></thead>
          <tbody>{[...byUnit].sort((a, b) => b.cpk - a.cpk).map(x => <tr key={x.u.id}><td><b>{x.u.number}</b></td><td>{s.fleets.find(f => f.id === x.u.fleetId)?.name}</td><td className="num">{x.kmRun.toLocaleString()}</td><td className={`num ${x.l100 > 40 ? 'red-t' : ''}`}>{x.l100.toFixed(1)}</td><td className="num">{money(x.cents, lang)}</td><td className="num">{money(x.tire, lang)}</td><td className="num"><b>{money(Math.round(x.cpk), lang, 2)}</b></td></tr>)}</tbody></table></div>}
        {tab === 'flags' && (flags.length ? <table className="t"><tbody>{flags.map(f => <tr key={f.id}><td>{date(f.at)}</td><td><b>{s.units.find(u => u.id === f.unitId)?.number}</b></td><td>{f.vendor} · {f.card}</td><td className="num">{f.litres} L · {money(f.cents, lang, 2)}</td><td className="flag"><AlertTriangle size={13} />{f.flag}</td></tr>)}</tbody></table> : <Empty title={tt('No flags', 'Aucune alerte')} />)}
        {tab === 'all' && <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Date', 'Date')}</th><th>{tt('Unit', 'Unité')}</th><th>{tt('Vendor', 'Fournisseur')}</th><th>{tt('Card', 'Carte')}</th><th className="num">L</th><th className="num">{tt('Amount', 'Montant')}</th><th className="num">{tt('Odometer', 'Odomètre')}</th></tr></thead>
          <tbody>{[...fuel].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200).map(f => <tr key={f.id}><td>{date(f.at)}</td><td>{s.units.find(u => u.id === f.unitId)?.number}</td><td>{f.vendor}</td><td className="mono">{f.card}</td><td className="num">{f.litres}</td><td className="num">{money(f.cents, lang, 2)}</td><td className="num">{f.odometerKm.toLocaleString()}</td></tr>)}</tbody></table></div>}
        {tab === 'ifta' && <div style={{ padding: 14 }}>
          <table className="t"><thead><tr><th>{tt('Jurisdiction', 'Territoire')}</th><th className="num">{tt('Distance (km)', 'Distance (km)')}</th><th className="num">{tt('Fuel bought (L)', 'Carburant acheté (L)')}</th><th className="num">{tt('Fuel used (L)', 'Carburant utilisé (L)')}</th><th className="num">{tt('Net taxable (L)', 'Net imposable (L)')}</th></tr></thead>
            <tbody><tr><td>Ontario</td><td className="num">{kmAll.toLocaleString()}</td><td className="num">{litres.toLocaleString()}</td><td className="num">{Math.round(kmAll * (litres / Math.max(1, kmAll))).toLocaleString()}</td><td className="num">0</td></tr></tbody></table>
          <p className="muted small">{tt('Distance by province or state comes from GPS once telematics is connected; this demo fleet stays in Ontario. Export goes to the quarterly IFTA return.', 'La distance par province vient du GPS une fois la télématique connectée.')}</p>
        </div>}
      </Card>
    </>
  );
}

// ---------------- purchasing ----------------
export function PurchasingPage() {
  const { tt, lang, date } = useT(); const s = useStore(x => x); const [msg, setMsg] = useState('');
  const low = s.stock.filter(x => x.min > 0 && x.qty < x.min);
  const item = (id: string) => s.prices.find(p => p.id === id);
  return (
    <>
      <PageHeader title={tt('Purchasing', 'Achats')} sub={tt('Vendors, their prices and lead times, and purchase orders. Low stock becomes draft POs at the cheapest vendor in one click.', 'Fournisseurs, prix et délais, bons de commande. Le stock bas devient des BC au meilleur prix en un clic.')}
        actions={<><NewPoButton /><button className="btn primary" disabled={!low.length} onClick={() => { const n = actions.autoPurchaseOrders(); setMsg(tt(`${n} draft purchase order(s) created for ${low.length} low-stock lines`, `${n} bon(s) créé(s)`)); }}><PackagePlus size={16} />{tt(`Reorder low stock (${low.length})`, `Réapprovisionner (${low.length})`)}</button></>} />
      {msg && <div className="banner good">{msg}</div>}
      <VendorsCard />
      <Card title={tt('Purchase orders', 'Bons de commande')} pad={false}>
        {!s.pos.length ? <Empty title={tt('No purchase orders', 'Aucun bon')} /> : <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>PO</th><th>{tt('Vendor', 'Fournisseur')}</th><th>{tt('Created', 'Créé')}</th><th>{tt('Lines', 'Lignes')}</th><th className="num">{tt('Total cost', 'Coût total')}</th><th>{tt('Status', 'Statut')}</th><th /></tr></thead>
          <tbody>{s.pos.map(p => <tr key={p.id}><td className="mono">PO-{p.number}{p.auto && <span className="muted small"> · auto</span>}</td><td>{s.vendors.find(v => v.id === p.vendorId)?.name}</td><td>{date(p.createdAt)}</td>
            <td className="wrap small">{p.lines.map(l => `${l.qty} × ${item(l.priceItemId)?.description} → ${l.location}`).join('; ')}</td>
            <td className="num">{money(p.lines.reduce((a, l) => a + l.qty * l.costCents, 0), lang, 2)}</td>
            <td><Pill tone={p.status === 'received' ? 'green' : p.status === 'sent' ? 'blue' : 'grey'}>{{ draft: tt('Draft', 'Brouillon'), sent: tt('Sent', 'Envoyé'), received: tt('Received', 'Reçu') }[p.status]}</Pill></td>
            <td className="row tight"><PoActions po={p} />{p.status === 'draft' && !HOSTED && <button className="btn sm" onClick={() => actions.setPoStatus(p.id, 'sent')}>{tt('Mark sent', 'Marquer envoyé')}</button>}
              {p.status === 'sent' && <button className="btn sm" onClick={() => actions.setPoStatus(p.id, 'received')}><PackageCheck size={14} />{tt('Receive into stock', 'Recevoir en stock')}</button>}</td></tr>)}</tbody></table></div>}
      </Card>
      <Card title={tt('Vendor price comparison', 'Comparaison des prix')} pad={false}>
        <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Item', 'Article')}</th><th className="num">{tt('Your sell price', 'Prix de vente')}</th>{s.vendors.map(v => <th key={v.id} className="num">{v.name}<div className="muted small">{v.leadDays} {tt('day lead', 'j de délai')}</div></th>)}</tr></thead>
          <tbody>{s.prices.filter(p => p.kind === 'tire').map(p => { const costs = s.vendors.map(v => v.prices[p.id]).filter(x => x != null); const best = Math.min(...costs); return <tr key={p.id}><td>{p.description}</td><td className="num">{money(p.priceCents, lang, 2)}</td>
            {s.vendors.map(v => <td key={v.id} className="num">{v.prices[p.id] != null ? <span className={v.prices[p.id] === best ? 'best' : ''}>{money(v.prices[p.id], lang, 2)}<span className="muted small"> · {Math.round((1 - v.prices[p.id] / p.priceCents) * 100)}%</span></span> : <span className="muted">—</span>}</td>)}</tr>; })}</tbody></table></div>
      </Card>
    </>
  );
}

// ---------------- fleet analytics ----------------
export function FleetAnalyticsPage() {
  const { tt, lang } = useT(); const { s, picker, inScope } = useScope();
  const units = s.units.filter(u => inScope(u.fleetId));
  const since = Date.now() - 84 * DAY;
  const rows = units.map(u => {
    const jobs = s.jobs.filter(j => (j.unitId === u.id) && Date.parse(j.createdAt) > since);
    const roadCalls = jobs.filter(j => j.type === 'road_call');
    const downH = roadCalls.reduce((a, j) => a + (j.completedAt && j.createdAt ? (Date.parse(j.completedAt) - Date.parse(j.createdAt)) / 36e5 : 2), 0);
    const spend = jobs.filter(j => j.approvedAt).reduce((a, j) => a + jobSubtotal(j), 0);
    const pmOver = s.pm.filter(p => p.unitId === u.id && pmDue(p, u).overdue).length;
    const insp = s.dvirs.filter(d => d.unitId === u.id).length;
    return { u, roadCalls: roadCalls.length, downH, spend, pmOver, insp, util: u.pos?.status === 'moving' ? 1 : u.pos?.status === 'idle' ? 0.5 : 0 };
  });
  const byFleet = s.fleets.filter(f => inScope(f.id)).map(f => { const r = rows.filter(x => x.u.fleetId === f.id); return { name: f.name, spend: Math.round(r.reduce((a, x) => a + x.spend, 0) / 100), down: Math.round(r.reduce((a, x) => a + x.downH, 0)) }; });
  const tractors = rows.filter(r => r.u.kind !== 'trailer');
  const compliance = { pm: s.pm.filter(p => units.some(u => u.id === p.unitId)).length, pmOver: rows.reduce((a, r) => a + r.pmOver, 0), insp: tractors.length ? Math.round((tractors.filter(r => r.insp > 0).length / tractors.length) * 100) : 0, reg: units.filter(u => u.regExpires && Date.parse(u.regExpires) < Date.now()).length };
  return (
    <>
      <PageHeader title={tt('Fleet analytics', 'Analyse de flotte')} sub={tt('Utilization, downtime, maintenance spend and compliance, last 12 weeks.', 'Utilisation, immobilisation, dépenses d’entretien et conformité, 12 semaines.')}
        actions={<button className="btn" onClick={() => csv('fleet-analytics.csv', [['Unit', 'Fleet', 'Road calls', 'Downtime h', 'Maintenance spend', 'PM overdue', 'Inspections'], ...rows.map(r => [r.u.number, s.fleets.find(f => f.id === r.u.fleetId)?.name ?? '', r.roadCalls, r.downH.toFixed(1), r.spend / 100, r.pmOver, r.insp])])}><Download size={16} />CSV</button>} />
      <div className="stats">
        <Stat label={tt('Utilization now', 'Utilisation actuelle')} value={`${Math.round((tractors.reduce((a, r) => a + r.util, 0) / Math.max(1, tractors.length)) * 100)}%`} sub={tt('tractors moving or idling', 'tracteurs en route ou au ralenti')} />
        <Stat label={tt('Downtime from road calls', 'Immobilisation (dépannages)')} value={`${Math.round(rows.reduce((a, r) => a + r.downH, 0))} h`} />
        <Stat label={tt('Maintenance spend', 'Dépenses d’entretien')} value={money(rows.reduce((a, r) => a + r.spend, 0), lang)} />
        <Stat label={tt('PM tasks overdue', 'Tâches PM en retard')} value={`${compliance.pmOver} / ${compliance.pm}`} tone={compliance.pmOver ? 'warn' : 'good'} />
      </div>
      <div className="grid-2" style={{ marginTop: 0 }}>
        <Card title={tt('Spend and downtime by fleet', 'Dépenses et immobilisation par flotte')}>{picker && <div style={{ marginBottom: 8 }}>{picker}</div>}
          <div style={{ height: 260 }}><ResponsiveContainer><BarChart data={byFleet} margin={{ top: 6, right: 8, left: -6, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e3e6eb" /><XAxis dataKey="name" tick={{ fontSize: 10.5 }} interval={0} angle={-18} textAnchor="end" height={52} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><RBar dataKey="spend" name={tt('Spend ($)', 'Dépenses ($)')} fill="#2457c5" radius={[3, 3, 0, 0]} isAnimationActive={false} /><RBar dataKey="down" name={tt('Downtime (h)', 'Immobilisation (h)')} fill="#d98e04" radius={[3, 3, 0, 0]} isAnimationActive={false} /></BarChart></ResponsiveContainer></div></Card>
        <Card title={tt('Compliance audit', 'Audit de conformité')}>
          <ul className="list">
            <li><span>{tt('Tractors with a driver inspection this week', 'Tracteurs inspectés cette semaine')}</span><b>{compliance.insp}%</b></li>
            <li><span>{tt('PM tasks overdue', 'Tâches PM en retard')}</span><b className={compliance.pmOver ? 'red-t' : ''}>{compliance.pmOver}</b></li>
            <li><span>{tt('Registrations expired', 'Immatriculations expirées')}</span><b className={compliance.reg ? 'red-t' : ''}>{compliance.reg}</b></li>
            <li><span>{tt('Torque records with re-torque confirmed', 'Couples avec resserrage confirmé')}</span><b>{(() => { const t = s.jobs.filter(j => inScope(j.fleetId)).flatMap(j => j.torque); return t.length ? Math.round((t.filter(x => x.retorqueConfirmedAt).length / t.length) * 100) : 100; })()}%</b></li>
            <li><span>{tt('Hours-of-service (ELD) violations', 'Infractions heures de service')}</span><span className="muted small">{tt('needs ELD connection', 'connexion ELD requise')}</span></li>
          </ul>
        </Card>
      </div>
      <Card title={tt('Units by downtime', 'Unités par immobilisation')} pad={false}>
        <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Unit', 'Unité')}</th><th>{tt('Fleet', 'Flotte')}</th><th className="num">{tt('Road calls', 'Dépannages')}</th><th className="num">{tt('Downtime', 'Immobilisation')}</th><th className="num">{tt('Spend', 'Dépenses')}</th><th className="num">{tt('PM overdue', 'PM en retard')}</th></tr></thead>
          <tbody>{[...rows].sort((a, b) => b.downH - a.downH).slice(0, 15).map(r => <tr key={r.u.id}><td><Link to={`/units/${r.u.id}`}><b>{r.u.number}</b></Link></td><td>{s.fleets.find(f => f.id === r.u.fleetId)?.name}</td><td className="num">{r.roadCalls}</td><td className="num">{r.downH.toFixed(1)} h</td><td className="num">{money(r.spend, lang)}</td><td className="num">{r.pmOver || '—'}</td></tr>)}</tbody></table></div>
      </Card>
    </>
  );
}

// ---------------- integrations ----------------
export function IntegrationsPage() {
  const { tt } = useT(); const [open, setOpen] = useState<string>();
  const groups: Array<{ name: string; items: Array<{ id: string; name: string; powers: string; status: 'demo' | 'ready' | 'built' }> }> = [
    { name: tt('Telematics and GPS', 'Télématique et GPS'), items: [
      { id: 'geotab', name: 'Geotab', powers: tt('Live GPS on the map, geofence alerts, engine fault codes (DTC) to work orders, odometer and engine hours for PM, driver behaviour, ELD hours of service, IFTA distance by province', 'GPS en direct, alertes, codes défaut, odomètre, comportement, ELD, IFTA'), status: 'demo' },
      { id: 'samsara', name: 'Samsara', powers: tt('Same as Geotab, plus dashcam clips on safety events', 'Comme Geotab, plus vidéos de caméra'), status: 'demo' },
      { id: 'motive', name: 'Motive (KeepTruckin)', powers: tt('Same as Geotab, plus driver DVIRs from the Motive app', 'Comme Geotab, plus inspections Motive'), status: 'demo' },
    ] },
    { name: tt('Fuel cards', 'Cartes carburant'), items: [
      { id: 'wex', name: 'WEX / Esso Cardlock', powers: tt('Daily fuel transactions, fraud flags, fuel economy', 'Transactions quotidiennes, fraude, consommation'), status: 'ready' },
      { id: 'comdata', name: 'Comdata / Fleetcor', powers: tt('Same, by nightly file', 'Idem, par fichier nocturne'), status: 'ready' },
    ] },
    { name: tt('Accounting and payments', 'Comptabilité et paiements'), items: [
      { id: 'qbo', name: 'QuickBooks Online', powers: tt('Invoices and payments sync; CSV export works today', 'Synchronisation des factures; export CSV disponible'), status: 'built' },
      { id: 'xero', name: 'Xero', powers: tt('Invoices and payments sync', 'Synchronisation des factures'), status: 'ready' },
    ] },
    { name: tt('Messaging, booking, documents', 'Messagerie, réservation, documents'), items: [
      { id: 'resend', name: tt('Email (Resend)', 'Courriel (Resend)'), powers: tt('Invoices emailed to the fleet with an office copy, from the truck', 'Factures envoyées à la flotte avec copie au bureau'), status: 'built' },
      { id: 'twilio', name: 'SMS (Twilio)', powers: tt('Re-torque reminders to drivers, job updates, inbound texts to Inbox', 'Rappels de resserrage, mises à jour, textos entrants'), status: 'ready' },
      { id: 'cal', name: 'Cal.com', powers: tt('Fleets book yard checks and shop visits online', 'Les flottes réservent en ligne'), status: 'ready' },
      { id: 'docuseal', name: 'DocuSeal', powers: tt('Signed quotes and service agreements', 'Devis et contrats signés'), status: 'ready' },
      { id: 'paperless', name: 'Paperless-ngx', powers: tt('Scanned POs and vendor invoices filed against jobs', 'BC et factures numérisés classés par travail'), status: 'ready' },
    ] },
  ];
  const label = { demo: [tt('Demo data', 'Données démo'), 'amber'], ready: [tt('Ready to connect', 'Prêt à connecter'), 'grey'], built: [tt('Working', 'Fonctionnel'), 'green'] } as const;
  return (
    <>
      <PageHeader title={tt('Integrations', 'Intégrations')} sub={tt('Connect the systems your fleets already use. Hardware data (GPS, ELD, dashcams, engine codes) comes through a telematics provider; TreadFleet does not sell devices.', 'Connectez les systèmes déjà utilisés. Les données matérielles passent par un fournisseur de télématique.')} />
      {groups.map(g => <Card key={g.name} title={g.name} pad={false}>
        {g.items.map(i => <div key={i.id} className="integ">
          <Plug size={18} /><div className="grow"><b>{i.name}</b><div className="muted small">{i.powers}</div></div>
          <Pill tone={label[i.status][1]}>{i.status === 'built' ? <CheckCircle2 size={12} /> : <CircleDashed size={12} />}{label[i.status][0]}</Pill>
          <button className="btn sm" onClick={() => setOpen(i.name)}>{i.status === 'built' ? tt('Settings', 'Réglages') : tt('Connect', 'Connecter')}</button>
        </div>)}
      </Card>)}
      <Drawer open={!!open} onClose={() => setOpen(undefined)} title={open ?? ''}>
        <p>{tt('Connecting uses the provider’s own sign-in (OAuth) or an API key you create in their portal. The owner approves the connection; keys are stored encrypted on the server, never in the browser.', 'La connexion utilise l’authentification du fournisseur ou une clé API. Les clés sont chiffrées sur le serveur.')}</p>
        <p className="muted small">{tt('This demo has no server, so connections are not live here. In the hosted app this opens the provider’s sign-in.', 'Cette démo n’a pas de serveur; dans l’application hébergée, ceci ouvre la connexion du fournisseur.')}</p>
      </Drawer>
    </>
  );
}
