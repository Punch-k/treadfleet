import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { jobSubtotal, money, tireForecasts, weeklyRevenue } from '../data/selectors';
import { posKey, type Rule } from '../domain/fleet';
import { Card, PageHeader, Pill, Tabs, Stat, Bar as Meter, Tread } from './kit';

const csv = (name: string, rows: string[][]) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' })); a.download = name; a.click(); };

export function ReportsPage() {
  const { tt, lang } = useT(); const s = useStore(x => x);
  const [tab, setTab] = useState<'revenue' | 'techs' | 'tires' | 'fleets'>('revenue');
  const billed = s.jobs.filter(j => j.approvedAt);
  const rev = useMemo(() => weeklyRevenue(s), [s]);
  const byFleet = s.fleets.map(f => { const js = billed.filter(j => j.fleetId === f.id); return { name: f.name, revenue: Math.round(js.reduce((a, j) => a + jobSubtotal(j), 0) / 100), jobs: js.length }; }).sort((a, b) => b.revenue - a.revenue);
  const byTech = s.techs.map(t => {
    const js = s.jobs.filter(j => j.techName === t.name && j.completedAt);
    const hrs = js.reduce((a, j) => a + (j.durationMin ?? 0) / 60, 0);
    const rc = js.filter(j => j.type === 'road_call');
    return { name: t.name, jobs: js.length, revenue: Math.round(js.filter(j => j.approvedAt).reduce((a, j) => a + jobSubtotal(j), 0) / 100), hours: Math.round(hrs), roadCalls: rc.length, tires: js.reduce((a, j) => a + j.torque.length, 0) };
  }).sort((a, b) => b.revenue - a.revenue);
  const sizeMap: Record<string, number> = {};
  for (const j of billed) for (const l of j.lines) { const p = s.prices.find(x => x.id === l.priceItemId); if (p?.kind === 'tire' && p.size) sizeMap[p.size] = (sizeMap[p.size] ?? 0) + l.qty; }
  const bySize = Object.entries(sizeMap).map(([size, qty]) => ({ size, qty })).sort((a, b) => b.qty - a.qty);
  const total = billed.reduce((a, j) => a + jobSubtotal(j), 0);
  const avgTicket = billed.length ? total / billed.length : 0;
  const maxF = Math.max(1, ...byFleet.map(x => x.revenue));
  return (
    <>
      <PageHeader title={tt('Reports', 'Rapports')} sub={tt('Last 12 weeks. Every table exports to CSV.', '12 dernières semaines. Chaque tableau s’exporte en CSV.')} />
      <div className="stats">
        <Stat label={tt('Invoiced', 'Facturé')} value={money(total, lang)} tone="good" />
        <Stat label={tt('Invoices', 'Factures')} value={billed.length} />
        <Stat label={tt('Average invoice', 'Facture moyenne')} value={money(avgTicket, lang)} />
        <Stat label={tt('Tires installed', 'Pneus posés')} value={bySize.reduce((a, x) => a + x.qty, 0)} />
      </div>
      <Tabs value={tab} onChange={setTab} items={[['revenue', tt('Revenue', 'Revenus')], ['fleets', tt('By fleet', 'Par flotte')], ['techs', tt('Technicians', 'Techniciens')], ['tires', tt('Tire usage', 'Utilisation des pneus')]]} />
      {tab === 'revenue' && <Card title={tt('Invoiced vs collected per week (CAD)', 'Facturé et encaissé par semaine ($ CA)')} actions={<button className="btn sm" onClick={() => csv('revenue.csv', [['week', 'invoiced', 'collected'], ...rev.map(r => [r.week, String(r.invoiced), String(r.paid)])])}><Download size={14} />CSV</button>}>
        <div style={{ height: 320 }}><ResponsiveContainer><BarChart data={rev} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5de" /><XAxis dataKey="week" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={v => money(Number(v) * 100, lang)} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="invoiced" name={tt('Invoiced', 'Facturé')} fill="#14181b" radius={[3, 3, 0, 0]} /><Bar dataKey="paid" name={tt('Collected', 'Encaissé')} fill="#ffc21a" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
      </Card>}
      {tab === 'fleets' && <Card title={tt('Revenue by fleet', 'Revenus par flotte')} actions={<button className="btn sm" onClick={() => csv('fleets.csv', [['fleet', 'revenue', 'jobs'], ...byFleet.map(r => [r.name, String(r.revenue), String(r.jobs)])])}><Download size={14} />CSV</button>} pad={false}>
        <table className="t"><thead><tr><th>{tt('Fleet', 'Flotte')}</th><th style={{ width: '40%' }} /><th className="num">{tt('Revenue', 'Revenus')}</th><th className="num">{tt('Invoices', 'Factures')}</th></tr></thead>
          <tbody>{byFleet.map(r => <tr key={r.name}><td><b>{r.name}</b></td><td><Meter value={r.revenue} max={maxF} /></td><td className="num">{money(r.revenue * 100, lang)}</td><td className="num">{r.jobs}</td></tr>)}</tbody></table>
      </Card>}
      {tab === 'techs' && <Card title={tt('Technician productivity', 'Productivité des techniciens')} actions={<button className="btn sm" onClick={() => csv('technicians.csv', [['technician', 'jobs', 'road_calls', 'tires', 'hours', 'revenue'], ...byTech.map(r => [r.name, String(r.jobs), String(r.roadCalls), String(r.tires), String(r.hours), String(r.revenue)])])}><Download size={14} />CSV</button>} pad={false}>
        <table className="t"><thead><tr><th>{tt('Technician', 'Technicien')}</th><th className="num">{tt('Jobs', 'Travaux')}</th><th className="num">{tt('Road calls', 'Appels')}</th><th className="num">{tt('Wheels torqued', 'Roues serrées')}</th><th className="num">{tt('Hours on jobs', 'Heures sur travaux')}</th><th className="num">{tt('Revenue', 'Revenus')}</th><th className="num">{tt('Per hour', "À l'heure")}</th></tr></thead>
          <tbody>{byTech.map(r => <tr key={r.name}><td><b>{r.name}</b></td><td className="num">{r.jobs}</td><td className="num">{r.roadCalls}</td><td className="num">{r.tires}</td><td className="num">{r.hours}</td><td className="num">{money(r.revenue * 100, lang)}</td><td className="num">{r.hours ? money((r.revenue / r.hours) * 100, lang) : '—'}</td></tr>)}</tbody></table>
      </Card>}
      {tab === 'tires' && <Card title={tt('Tires installed by size', 'Pneus posés par dimension')} actions={<button className="btn sm" onClick={() => csv('tire-usage.csv', [['size', 'qty'], ...bySize.map(r => [r.size, String(r.qty)])])}><Download size={14} />CSV</button>}>
        <div style={{ height: 300 }}><ResponsiveContainer><BarChart data={bySize} layout="vertical" margin={{ left: 40 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e7e5de" /><XAxis type="number" tick={{ fontSize: 11 }} /><YAxis type="category" dataKey="size" tick={{ fontSize: 12 }} width={100} /><Tooltip /><Bar dataKey="qty" name={tt('Tires', 'Pneus')} fill="#2f6fd6" radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer></div>
      </Card>}
    </>
  );
}

const RULES: Record<Rule['id'], { en: string; fr: string; den: string; dfr: string; unit?: [string, string] }> = {
  low_tread: { en: 'Low tread', fr: 'Usure basse', den: 'Alert when a tire on a customer unit is at or below this depth.', dfr: "Alerte quand un pneu d'une unité client est à ce seuil ou moins.", unit: ['/32', '/32'] },
  torque_range: { en: 'Torque out of range', fr: 'Couple hors plage', den: 'Flag torque values outside 300–900 ft-lb (TMC guidance for disc wheels).', dfr: 'Signale les valeurs hors 300–900 lb-pi (recommandation TMC pour roues à disque).' },
  po_missing: { en: 'Missing PO', fr: 'BC manquant', den: "Flag jobs waiting for approval without the fleet's required PO.", dfr: 'Signale les travaux à approuver sans le BC exigé par la flotte.' },
  retorque_overdue: { en: 'Re-torque not confirmed', fr: 'Resserrage non confirmé', den: 'Alert when a re-torque is not confirmed within this many hours.', dfr: "Alerte quand un resserrage n'est pas confirmé dans ce délai.", unit: ['h', 'h'] },
  invoice_overdue: { en: 'Overdue invoice', fr: 'Facture en retard', den: 'Mark overdue invoices high priority after this many days.', dfr: 'Priorité élevée pour les factures en retard après ce nombre de jours.', unit: ['days', 'jours'] },
  low_stock: { en: 'Low stock', fr: 'Stock bas', den: 'Alert when a location drops below its minimum.', dfr: 'Alerte quand un emplacement passe sous son minimum.' },
};

export function CompliancePage() {
  const { tt, lang, date, ago } = useT(); const nav = useNavigate(); const s = useStore(x => x);
  const [tab, setTab] = useState<'retorque' | 'forecast' | 'rules'>('retorque');
  const open = s.jobs.flatMap(j => j.torque.map((t, i) => ({ j, t, i }))).filter(x => !x.t.retorqueConfirmedAt).sort((a, b) => a.t.recordedAt.localeCompare(b.t.recordedAt));
  const all = s.jobs.flatMap(j => j.torque); const confirmed = all.filter(t => t.retorqueConfirmedAt).length;
  const fc = useMemo(() => tireForecasts(s).slice(0, 60), [s]);
  return (
    <>
      <PageHeader title={tt('Safety & rules', 'Sécurité et règles')} sub={tt('Re-torque follow-up, tire replacement forecasts and the alerts you want to see.', 'Suivi des resserrages, prévisions de remplacement et alertes souhaitées.')} />
      <div className="stats">
        <Stat label={tt('Wheels torque-logged (12 wk)', 'Roues consignées (12 sem.)')} value={all.length} />
        <Stat label={tt('Re-torque confirmed', 'Resserrages confirmés')} value={`${all.length ? Math.round(confirmed / all.length * 100) : 0}%`} tone="good" />
        <Stat label={tt('Re-torques open', 'Resserrages ouverts')} value={open.length} tone={open.length ? 'warn' : 'good'} />
        <Stat label={tt('Tires due within 30 days', 'Pneus à remplacer sous 30 jours')} value={fc.filter(x => x.due && Date.parse(x.due) < Date.now() + 30 * 864e5).length} tone="info" />
      </div>
      <Tabs value={tab} onChange={setTab} items={[['retorque', tt('Re-torque follow-up', 'Suivi des resserrages'), open.length], ['forecast', tt('Tire forecast', 'Prévision des pneus')], ['rules', tt('Rules & alerts', 'Règles et alertes')]]} />
      {tab === 'retorque' && <Card pad={false}><table className="t"><thead><tr><th>{tt('Job', 'Travail')}</th><th>{tt('Fleet / unit', 'Flotte / unité')}</th><th>{tt('Position', 'Position')}</th><th className="num">ft-lb</th><th>{tt('Torqued', 'Serré')}</th><th /></tr></thead>
        <tbody>{open.slice(0, 80).map(({ j, t, i }) => <tr key={`${j.id}${i}`}><td className="mono click-t" onClick={() => nav(`/jobs/${j.id}`)}>#{j.number}</td><td>{s.fleets.find(f => f.id === j.fleetId)?.name} · {j.unit}</td><td>{posKey(t.position)}</td><td className="num">{t.valueFtLb}</td><td>{ago(t.recordedAt)}</td>
          <td className="num"><button className="btn sm" onClick={() => actions.setTorque(j.id, j.torque.map((x, k) => k === i ? { ...x, retorqueConfirmedAt: new Date().toISOString() } : x))}>{tt('Confirm re-torque', 'Confirmer le resserrage')}</button></td></tr>)}</tbody></table>
        {!open.length && <p className="muted" style={{ padding: 16 }}>{tt('Every re-torque is confirmed.', 'Tous les resserrages sont confirmés.')}</p>}
        <p className="muted small" style={{ padding: '0 16px 14px' }}>{tt('Drivers get a text reminder at the re-torque distance once SMS is connected (pilot release).', 'Les chauffeurs recevront un rappel par texto au kilométrage prévu une fois les textos connectés (version pilote).')}</p>
      </Card>}
      {tab === 'forecast' && <Card title={tt('Replace-by dates from tread wear trend (limit 4/32)', 'Dates de remplacement selon la tendance d’usure (limite 4/32)')} pad={false}><table className="t"><thead><tr><th>{tt('Fleet', 'Flotte')}</th><th>{tt('Unit', 'Unité')}</th><th>{tt('Position', 'Position')}</th><th>{tt('Now', 'Actuel')}</th><th className="num">{tt('Wear / month', 'Usure / mois')}</th><th>{tt('Replace by', 'Remplacer avant')}</th></tr></thead>
        <tbody>{fc.map(x => <tr key={x.unitId + x.posKey} className="click" onClick={() => nav(`/units/${x.unitId}`)}><td>{x.fleet}</td><td><b>{x.unit}</b></td><td>{x.posKey}</td><td><Tread v={x.current} /></td><td className="num">{x.rate}/32</td><td>{x.due && Date.parse(x.due) < Date.now() + 30 * 864e5 ? <Pill tone="red">{date(x.due, { dateStyle: 'medium' })}</Pill> : date(x.due, { dateStyle: 'medium' })}</td></tr>)}</tbody></table></Card>}
      {tab === 'rules' && <div className="rules-grid">{s.rules.map(r => { const m = RULES[r.id]; return (
        <Card key={r.id}>
          <div className="row" style={{ justifyContent: 'space-between' }}><b>{lang === 'fr' ? m.fr : m.en}</b>
            <button className={`switch ${r.on ? 'on' : ''}`} role="switch" aria-checked={r.on} onClick={() => actions.setRule({ ...r, on: !r.on })}><i /></button></div>
          <p className="muted small">{lang === 'fr' ? m.dfr : m.den}</p>
          {r.threshold != null && <label className="row tight small">{tt('Threshold', 'Seuil')}<input type="number" value={r.threshold} onChange={e => actions.setRule({ ...r, threshold: +e.target.value })} style={{ width: 80 }} />{m.unit?.[lang === 'fr' ? 1 : 0]}</label>}
        </Card>); })}</div>}
    </>
  );
}
