import { useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Wrench, Siren, ClipboardCheck, DollarSign, Timer, RotateCw, AlertTriangle, ArrowRight } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, PieChart, Pie, Cell } from 'recharts';
import { useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { kpis, weeklyRevenue, alerts, money, isToday, jobTotal } from '../data/selectors';
import { Card, PageHeader, Stat, Pill, Avatar } from './kit';
import { MapView } from './MapView';
import { GettingStarted } from './Help';
import { useValue } from './Value';
import { TrendingUp } from 'lucide-react';

export function Dashboard() {
  const { tt, lang, time, ago } = useT(); const st = useStatus(); const nav = useNavigate();
  const s = useStore(x => x);
  const k = useMemo(() => kpis(s), [s]);
  const rev = useMemo(() => weeklyRevenue(s), [s]);
  const al = useMemo(() => alerts(s), [s]);
  const today = s.jobs.filter(j => isToday(j.scheduledAt) || (isToday(j.createdAt) && !j.scheduledAt));
  const byType = (['road_call', 'yard_check', 'shop'] as const).map(t => ({ name: st(t), value: s.jobs.filter(j => j.type === t).length }));
  const feed = s.jobs.flatMap(j => j.history.map(h => ({ ...h, job: j }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  const fleet = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '—';
  const v = useValue(90);
  const greeting = new Date().getHours() < 12 ? tt('Good morning', 'Bonjour') : tt('Good afternoon', 'Bon après-midi');
  return (
    <>
      <PageHeader title={greeting} sub={tt(`${today.length} jobs today · ${k.toApprove.length} invoices waiting for your approval`, `${today.length} travaux aujourd'hui · ${k.toApprove.length} factures attendent votre approbation`)}
        actions={<button className="btn" onClick={() => nav('/dispatch')}>{tt('Open dispatch', 'Ouvrir la répartition')}<ArrowRight size={16} /></button>} />
      <GettingStarted />
      <button className="value-strip" onClick={() => nav('/value')}>
        <TrendingUp size={20} />
        <span><b>{tt(`About ${money(v.total, lang)} returned in the last 90 days`, `Environ ${money(v.total, lang)} rapportés en 90 jours`)}</b>
          <span className="muted"> · {tt(`${v.adminHours.toFixed(0)} h of office time saved · ${money(v.leakage, lang)} billing leakage avoided · invoices out ${v.hrsToInvoice.toFixed(1)} h after the job · ${v.torqueRecs.length} torque records`, `${v.adminHours.toFixed(0)} h de bureau économisées · ${money(v.leakage, lang)} de pertes évitées · factures ${v.hrsToInvoice.toFixed(1)} h après le travail · ${v.torqueRecs.length} registres de couple`)}</span></span>
        <span className="link">{tt('See how', 'Voir le détail')} →</span>
      </button>
      <div className="stats">
        <Stat label={tt('Open jobs', 'Travaux ouverts')} value={k.open.length} icon={<Wrench size={18} />} sub={tt(`${s.jobs.filter(j => j.status === 'new').length} not assigned`, `${s.jobs.filter(j => j.status === 'new').length} non assignés`)} onClick={() => nav('/jobs')} />
        <Stat label={tt('Road calls today', "Appels aujourd'hui")} value={k.roadToday.length} icon={<Siren size={18} />} tone="warn" sub={tt('urgent first on the board', 'urgents en premier')} onClick={() => nav('/dispatch')} />
        <Stat label={tt('To approve', 'À approuver')} value={k.toApprove.length} icon={<ClipboardCheck size={18} />} tone="info" sub={money(k.toApprove.reduce((a, j) => a + jobTotal(j), 0), lang)} onClick={() => nav('/invoices?f=to_approve')} />
        <Stat label={tt('Invoiced this month', 'Facturé ce mois-ci')} value={money(k.invoicedMTD, lang)} icon={<DollarSign size={18} />} tone="good" sub={tt(`${money(k.receivable, lang)} receivable`, `${money(k.receivable, lang)} à recevoir`)} onClick={() => nav('/reports')} />
        <Stat label={tt('Job to invoice', 'Travail à facture')} value={`${k.avgHrs.toFixed(1)} h`} icon={<Timer size={18} />} sub={tt('average, last 60 jobs', 'moyenne, 60 derniers travaux')} />
        <Stat label={tt('Re-torques open', 'Resserrages ouverts')} value={k.retorqueDue.length} icon={<RotateCw size={18} />} tone={k.retorqueDue.length ? 'warn' : 'good'} sub={tt('not yet confirmed', 'pas encore confirmés')} onClick={() => nav('/compliance')} />
      </div>

      <div className="grid-dash">
        <Card title={tt("Today's board", 'Tableau du jour')} actions={<Link className="link" to="/dispatch">{tt('Dispatch', 'Répartition')}</Link>} pad={false}>
          <MapView techs={s.techs} jobs={today} onJob={id => nav(`/jobs/${id}`)} height={300} />
          <div className="list">
            {today.slice(0, 6).map(j => (
              <button key={j.id} className="list-row" onClick={() => nav(`/jobs/${j.id}`)}>
                <span className="mono muted">{time(j.scheduledAt ?? j.createdAt)}</span>
                <span className="grow"><b>{fleet(j.fleetId)}</b> · {j.unit || st(j.type)}<span className="muted small block">{j.location}</span></span>
                {j.priority === 'urgent' && <Pill k="urgent" />}<Pill k={j.status} />
                {j.techName ? <Avatar name={j.techName} color={s.techs.find(t => t.name === j.techName)?.color} size={24} /> : <span className="pill grey">{tt('Unassigned', 'Non assigné')}</span>}
              </button>
            ))}
          </div>
        </Card>

        <div className="col">
          <Card title={tt('Needs attention', 'À surveiller')} actions={<span className="pill red">{al.length}</span>}>
            <div className="alerts">
              {al.slice(0, 7).map(a => <button key={a.id} className={`alert-row ${a.severity}`} onClick={() => nav(a.href)}><AlertTriangle size={15} />{a.text[lang]}</button>)}
              {!al.length && <div className="muted">{tt('Nothing needs attention.', 'Rien à signaler.')}</div>}
            </div>
          </Card>
          <Card title={tt('Recent activity', 'Activité récente')}>
            <ul className="feed">{feed.map((f, i) => <li key={i}><span className="muted small">{ago(f.at)}</span><span><b>{f.who}</b> · {f.what} · <Link to={`/jobs/${f.job.id}`}>#{f.job.number}</Link></span></li>)}</ul>
          </Card>
        </div>
      </div>

      <div className="grid-2">
        <Card title={tt('Invoiced and collected, last 12 weeks (CAD)', 'Facturé et encaissé, 12 dernières semaines ($ CA)')}>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={rev} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5de" />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => money(Number(v) * 100, lang)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="invoiced" name={tt('Invoiced', 'Facturé')} fill="#14181b" radius={[3, 3, 0, 0]} />
                <Bar dataKey="paid" name={tt('Collected', 'Encaissé')} fill="#ffc21a" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={tt('Jobs by type, last 12 weeks', 'Travaux par type, 12 dernières semaines')}>
          <div style={{ height: 260 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={byType} dataKey="value" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={2}>
                  {byType.map((_, i) => <Cell key={i} fill={['#e2a400', '#2f6fd6', '#14181b'][i]} />)}
                </Pie>
                <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </>
  );
}
