// Tire register: every tire by DOT code. Office sees all fleets; a fleet portal user sees only its own tires.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, PackagePlus, Search, ShieldAlert } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { money } from '../data/selectors';
import { Card, Drawer, Empty, PageHeader, Pill, SearchBox, Stat, Tabs } from './kit';
import { REMOVAL_REASONS, costByBrand, costPer1000Km, parseDot, recallMatches, removalPareto, tireAgeYears, tireAlerts, treadStatus, type Tire, type TireStatus } from '../domain/tires';

const per1000 = (cents: number, lang: string) => (cents / 100).toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2 });
const STATUS: Record<TireStatus, [string, string, string]> = {
  in_stock: ['In stock', 'En stock', 'blue'], mounted: ['Mounted', 'Monté', 'green'], removed: ['Removed (casing)', 'Retiré (carcasse)', 'grey'],
  at_retreader: ['At retreader', 'Au rechapeur', 'grey'], scrapped: ['Scrapped', 'Mis au rebut', 'grey'],
};

export function TiresPage({ fleetId }: { fleetId?: string }) {
  const { tt, lang } = useT(); const s = useStore(x => x);
  const [tab, setTab] = useState<'register' | 'alerts' | 'reports' | 'recall'>('register');
  const [q, setQ] = useState(''); const [status, setStatus] = useState<TireStatus | 'all'>('mounted');
  const [open, setOpen] = useState<Tire | null>(null); const [recv, setRecv] = useState(false);
  const mine = useMemo(() => (fleetId ? s.tires.filter(t => t.fleetId === fleetId) : s.tires), [s.tires, fleetId]);
  const unit = (id?: string) => s.units.find(u => u.id === id);
  const odo = (id?: string) => unit(id)?.odometerKm;
  const alerts = useMemo(() => tireAlerts(mine), [mine]);
  const brands = useMemo(() => costByBrand(mine, odo), [mine, s.units]); // eslint-disable-line react-hooks/exhaustive-deps
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const pareto = useMemo(() => removalPareto(mine, since), [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = mine.filter(t => (status === 'all' || t.status === status) && (!q || `${t.dot} ${t.brand} ${t.model ?? ''} ${t.size} ${unit(t.unitId)?.number ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const mounted = mine.filter(t => t.status === 'mounted');
  const reason = (r: keyof typeof REMOVAL_REASONS) => REMOVAL_REASONS[r][lang === 'fr' ? 'fr' : 'en'];
  const fleetName = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '—';

  return (
    <>
      <PageHeader title={tt('Tires', 'Pneus')} sub={tt('Every tire by DOT code: where it is, how it wears, why it came off and what it costs per 1,000 km.', 'Chaque pneu par code DOT : où il est, son usure, pourquoi il a été retiré et son coût par 1 000 km.')}
        actions={!fleetId && <button className="btn primary" onClick={() => setRecv(true)}><PackagePlus size={16} />{tt('Receive tires', 'Recevoir des pneus')}</button>} />
      <div className="stats">
        <Stat label={tt('Tires on the road', 'Pneus en service')} value={mounted.length} />
        <Stat label={tt('Below legal tread', 'Sous l’usure légale')} value={alerts.filter(a => a.kind === 'illegal').length} tone={alerts.some(a => a.kind === 'illegal') ? 'bad' : 'good'} onClick={() => setTab('alerts')} />
        <Stat label={tt('At pull point', 'Au point de retrait')} value={alerts.filter(a => a.kind === 'pull').length} tone="warn" onClick={() => setTab('alerts')} />
        <Stat label={tt('Over age limit', 'Au-delà de l’âge limite')} value={alerts.filter(a => a.kind === 'aged').length} tone="warn" onClick={() => setTab('alerts')} />
        {brands[0] && <Stat label={tt('Lowest cost / 1,000 km', 'Coût le plus bas / 1 000 km')} value={per1000(brands[0].per1000, lang)} sub={brands[0].brand} tone="good" onClick={() => setTab('reports')} />}
      </div>
      <Tabs value={tab} onChange={setTab} items={[['register', tt('Register', 'Registre'), mine.length], ['alerts', tt('Alerts', 'Alertes'), alerts.length], ['reports', tt('Cost & removals', 'Coûts et retraits')], ['recall', tt('Recall lookup', 'Recherche de rappel')]]} />

      {tab === 'register' && <Card pad={false}>
        <div className="row pad wrap">
          <SearchBox value={q} onChange={setQ} placeholder={tt('DOT, brand, size or unit', 'DOT, marque, dimension ou unité')} />
          <div className="chips">{(['mounted', 'in_stock', 'removed', 'scrapped', 'all'] as const).map(k => <button key={k} className={`chip ${status === k ? 'on' : ''}`} onClick={() => setStatus(k)}>{k === 'all' ? tt('All', 'Tous') : STATUS[k][lang === 'fr' ? 1 : 0]}</button>)}</div>
        </div>
        {rows.length === 0 ? <Empty title={tt('No tires match', 'Aucun pneu ne correspond')} /> : <div className="tscroll" tabIndex={0}><table className="t">
          <thead><tr><th>DOT</th><th>{tt('Tire', 'Pneu')}</th><th>{tt('Status', 'État')}</th>{!fleetId && <th>{tt('Fleet', 'Flotte')}</th>}<th>{tt('Unit · position', 'Unité · position')}</th><th className="num">{tt('Tread', 'Usure')}</th><th className="num">{tt('Age', 'Âge')}</th><th className="num">km</th><th className="num">{tt('$/1,000 km', '$/1 000 km')}</th></tr></thead>
          <tbody>{rows.slice(0, 300).map(t => {
            const u = unit(t.unitId); const ts = treadStatus(t.tread32, t.posKey); const age = tireAgeYears(t.dot); const c = t.status === 'mounted' || t.status === 'in_stock' ? undefined : costPer1000Km(t);
            const km = t.kmRun + (t.status === 'mounted' && t.mountedKm != null && u?.odometerKm != null ? u.odometerKm - t.mountedKm : 0);
            return <tr key={t.id} className="click" onClick={() => setOpen(t)}>
              <td className="mono nowrap">{t.dot}</td><td>{t.brand} {t.model ?? ''} <span className="muted small">{t.size}{t.kind === 'retread' ? ` · R${t.retreads}` : ''}</span></td>
              <td><Pill tone={STATUS[t.status][2]}>{STATUS[t.status][lang === 'fr' ? 1 : 0]}</Pill></td>
              {!fleetId && <td>{t.fleetId ? fleetName(t.fleetId) : '—'}</td>}
              <td>{u ? <Link to={`/units/${u.id}`} onClick={e => e.stopPropagation()}>{u.number}</Link> : '—'}{t.posKey && <span className="muted small"> · {t.posKey}</span>}</td>
              <td className={`num ${ts === 'illegal' ? 'flag' : ts === 'pull' ? 'warn-t' : ''}`}>{t.tread32 != null ? `${t.tread32}/32` : '—'}</td>
              <td className="num nowrap">{age != null ? `${age.toFixed(1)} ${tt('y', 'a')}` : '—'}</td><td className="num">{km ? km.toLocaleString() : '—'}</td><td className="num">{c != null ? per1000(c, lang) : <span className="muted" title={tt('Shown when the tire comes off', 'Affiché au retrait du pneu')}>—</span>}</td>
            </tr>;
          })}</tbody></table>{rows.length > 300 && <p className="muted small pad">{tt(`Showing 300 of ${rows.length}. Search to narrow.`, `300 sur ${rows.length}. Cherchez pour filtrer.`)}</p>}</div>}
      </Card>}

      {tab === 'alerts' && <Card pad={false}>{alerts.length === 0 ? <Empty title={tt('No tire needs action', 'Aucun pneu à traiter')} /> : <table className="t">
        <thead><tr><th>{tt('Issue', 'Problème')}</th><th>DOT</th><th>{tt('Unit · position', 'Unité · position')}</th>{!fleetId && <th>{tt('Fleet', 'Flotte')}</th>}<th>{tt('Detail', 'Détail')}</th></tr></thead>
        <tbody>{alerts.map((a, i) => <tr key={i} className="click" onClick={() => setOpen(a.tire)}>
          <td>{a.kind === 'illegal' ? <Pill tone="red"><AlertTriangle size={12} />{tt('Below legal minimum', 'Sous le minimum légal')}</Pill> : a.kind === 'pull' ? <Pill tone="amber">{tt('Pull point', 'Point de retrait')}</Pill> : <Pill tone="amber">{tt('Over age limit', 'Âge limite dépassé')}</Pill>}</td>
          <td className="mono">{a.tire.dot}</td><td>{unit(a.tire.unitId)?.number ?? '—'} <span className="muted small">{a.tire.posKey}</span></td>{!fleetId && <td>{fleetName(a.tire.fleetId)}</td>}<td>{a.detail}</td>
        </tr>)}</tbody></table>}
        <p className="muted small pad">{tt('Legal minimum used: 4/32" steer, 2/32" other positions. Pull points 6/32" steer, 4/32" other. Age limits 7 years steer, 10 years other (fleet policy; change in Settings).', 'Minimum légal : 4/32 po direction, 2/32 po autres. Retrait : 6/32 direction, 4/32 autres. Âge : 7 ans direction, 10 ans autres (politique de flotte).')}</p>
      </Card>}

      {tab === 'reports' && <div className="grid2">
        <Card title={tt('Cost per 1,000 km by brand', 'Coût par 1 000 km par marque')}>
          {brands.length === 0 ? <p className="muted">{tt('Needs tires with at least 1,000 km recorded.', 'Requiert des pneus avec au moins 1 000 km.')}</p> : <table className="t compact"><thead><tr><th>{tt('Brand', 'Marque')}</th><th className="num">{tt('Tires', 'Pneus')}</th><th className="num">km</th><th className="num">{tt('$/1,000 km', '$/1 000 km')}</th></tr></thead>
            <tbody>{brands.map(b => <tr key={b.brand}><td>{b.brand}</td><td className="num">{b.tires}</td><td className="num">{b.km.toLocaleString()}</td><td className="num"><b>{per1000(b.per1000, lang)}</b></td></tr>)}</tbody></table>}
          <p className="muted small">{tt('Finished tire lives only: purchase or retread cost divided by km run. Cheaper per tire is not cheaper per km.', 'Coût d’achat ou de rechapage divisé par les km parcourus.')}</p>
        </Card>
        <Card title={tt('Why tires came off (last 12 months)', 'Pourquoi les pneus ont été retirés (12 mois)')}>
          {pareto.length === 0 ? <p className="muted">{tt('No removals recorded yet.', 'Aucun retrait enregistré.')}</p> : <table className="t compact"><tbody>{pareto.map(p => {
            const max = pareto[0].count; const group = REMOVAL_REASONS[p.reason].group;
            return <tr key={p.reason}><td>{reason(p.reason)}</td><td style={{ width: '45%' }}><span className="bar"><i className={group === 'wear' ? 'green' : group === 'maintenance' || group === 'failure' ? 'red' : 'amber'} style={{ width: `${(100 * p.count) / max}%` }} /></span></td><td className="num">{p.count}</td></tr>;
          })}</tbody></table>}
          {pareto.some(p => p.reason === 'run_flat') && <div className="banner warn small"><ShieldAlert size={14} />{tt('Run-flat and underinflation removals are preventable: check pressures at every yard check.', 'Les retraits pour roulage à plat sont évitables : vérifiez les pressions à chaque visite.')}</div>}
        </Card>
      </div>}

      {tab === 'recall' && <RecallLookup tires={mine} onOpen={setOpen} />}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.dot ?? ''}>{open && <TireHistory t={open} />}</Drawer>
      <Drawer open={recv} onClose={() => setRecv(false)} title={tt('Receive tires', 'Recevoir des pneus')}><ReceiveForm onDone={() => setRecv(false)} /></Drawer>
    </>
  );
}

function TireHistory({ t }: { t: Tire }) {
  const { tt, lang, date } = useT(); const s = useStore(x => x);
  const d = parseDot(t.dot);
  return <>
    <p><b>{t.brand} {t.model}</b> · {t.size} · {t.kind === 'retread' ? tt(`retread ×${t.retreads}`, `rechapé ×${t.retreads}`) : tt('new', 'neuf')} · {money(t.costCents, lang)}</p>
    {d.valid && <p className="muted small">{tt(`Made week ${d.week} of ${d.year}, plant ${d.plant}.`, `Fabriqué semaine ${d.week} de ${d.year}, usine ${d.plant}.`)}</p>}
    <ol className="timeline">{[...t.events].reverse().map((e, i) => <li key={i}><span className="tl-dot" /><div>
      <b>{e.kind === 'mounted' ? tt('Mounted', 'Monté') : e.kind === 'removed' ? tt('Removed', 'Retiré') : e.kind === 'scrapped' ? tt('Scrapped', 'Mis au rebut') : e.kind === 'received' ? tt('Received', 'Reçu') : e.kind}</b>
      {e.unitId && <> · {s.units.find(u => u.id === e.unitId)?.number} {e.posKey}</>}{e.reason && <> · {REMOVAL_REASONS[e.reason][lang === 'fr' ? 'fr' : 'en']}</>}{e.tread32 != null && <> · {e.tread32}/32</>}{e.km != null && <> · {e.km.toLocaleString()} km</>}
      <div className="muted small">{date(e.at)}{e.jobId && <> · <Link to={`/jobs/${e.jobId}`}>{tt('job', 'travail')}</Link></>}</div></div></li>)}</ol>
  </>;
}

function RecallLookup({ tires, onOpen }: { tires: Tire[]; onOpen: (t: Tire) => void }) {
  const { tt } = useT(); const s = useStore(x => x);
  const [plant, setPlant] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const ok = /^[A-Z0-9]{2,3}$/i.test(plant) && /^\d{4}$/.test(from) && /^\d{4}$/.test(to);
  const hits = ok ? recallMatches(tires, plant, from, to) : [];
  return <Card title={tt('Find tires in a recall', 'Trouver les pneus visés par un rappel')}>
    <p className="muted small">{tt('Enter the plant code and the date-code range from the recall notice (Transport Canada or the manufacturer). Week and year as WWYY.', 'Entrez le code d’usine et la plage de dates de l’avis de rappel (SSAA).')}</p>
    <div className="row wrap">
      <label>{tt('Plant code', 'Code d’usine')}<input value={plant} onChange={e => setPlant(e.target.value.toUpperCase())} maxLength={3} placeholder="4B" /></label>
      <label>{tt('From (WWYY)', 'Du (SSAA)')}<input value={from} onChange={e => setFrom(e.target.value.replace(/\D/g, ''))} maxLength={4} placeholder="0121" /></label>
      <label>{tt('To (WWYY)', 'Au (SSAA)')}<input value={to} onChange={e => setTo(e.target.value.replace(/\D/g, ''))} maxLength={4} placeholder="5221" /></label>
    </div>
    {ok && (hits.length === 0 ? <div className="banner good"><Search size={14} />{tt('No tire in the register matches this recall.', 'Aucun pneu du registre ne correspond.')}</div> : <>
      <div className="banner bad"><AlertTriangle size={14} />{tt(`${hits.length} tires match. Mounted ones should be replaced.`, `${hits.length} pneus correspondent. Remplacez ceux qui sont montés.`)}</div>
      <table className="t compact"><tbody>{hits.map(t => <tr key={t.id} className="click" onClick={() => onOpen(t)}><td className="mono nowrap">{t.dot}</td><td>{t.brand} {t.size}</td><td>{t.status}</td><td>{s.units.find(u => u.id === t.unitId)?.number ?? '—'} {t.posKey ?? ''}</td></tr>)}</tbody></table>
    </>)}
  </Card>;
}

function ReceiveForm({ onDone }: { onDone: () => void }) {
  const { tt } = useT();
  const [f, setF] = useState({ brand: 'Michelin', model: '', size: '11R22.5', loadRange: 'G', kind: 'new' as 'new' | 'retread', cost: '', dots: '' });
  const [err, setErr] = useState('');
  const dots = f.dots.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
  const checked = dots.map(d => ({ raw: d, ...parseDot(d) }));
  function save() {
    setErr('');
    const cost = Math.round(Number(f.cost) * 100);
    if (!dots.length) return setErr(tt('Enter at least one DOT code.', 'Entrez au moins un code DOT.'));
    if (checked.some(c => !c.valid)) return setErr(tt('Fix the DOT codes marked in red.', 'Corrigez les codes DOT en rouge.'));
    if (!(cost > 0)) return setErr(tt('Enter the cost per tire.', 'Entrez le coût par pneu.'));
    try { actions.receiveTires(checked.map(c => ({ dot: c.normalised, brand: f.brand.trim(), model: f.model.trim() || undefined, size: f.size.trim(), loadRange: f.loadRange, kind: f.kind, retreads: f.kind === 'retread' ? 1 : 0, costCents: cost }))); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }
  return <div className="form">
    <div className="grid2"><label>{tt('Brand', 'Marque')}<input value={f.brand} onChange={e => setF({ ...f, brand: e.target.value })} /></label><label>{tt('Model', 'Modèle')}<input value={f.model} onChange={e => setF({ ...f, model: e.target.value })} /></label>
      <label>{tt('Size', 'Dimension')}<input value={f.size} onChange={e => setF({ ...f, size: e.target.value })} /></label><label>{tt('Load range', 'Indice de charge')}<input value={f.loadRange} onChange={e => setF({ ...f, loadRange: e.target.value })} /></label>
      <label>{tt('Type', 'Type')}<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as 'new' | 'retread' })}><option value="new">{tt('New', 'Neuf')}</option><option value="retread">{tt('Retread', 'Rechapé')}</option></select></label>
      <label>{tt('Cost per tire ($)', 'Coût par pneu ($)')}<input inputMode="decimal" value={f.cost} onChange={e => setF({ ...f, cost: e.target.value })} /></label></div>
    <label>{tt('DOT codes, one per line (scan or type)', 'Codes DOT, un par ligne')}<textarea rows={5} value={f.dots} onChange={e => setF({ ...f, dots: e.target.value })} placeholder={'DOT B6 1X ABC 4125\nDOT B6 1X ABC 4125'} /></label>
    {checked.length > 0 && <div className="chips">{checked.map((c, i) => <span key={i} className={`chip ${c.valid ? 'on' : 'bad'}`}>{c.valid ? `${c.normalised} · ${c.week}/${c.year}` : `${c.raw} ✗`}</span>)}</div>}
    {err && <div className="banner bad">{err}</div>}
    <button className="btn primary" onClick={save}>{tt(`Receive ${dots.length || ''} tires`, `Recevoir ${dots.length || ''} pneus`)}</button>
  </div>;
}
