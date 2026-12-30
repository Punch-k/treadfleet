import { useState } from 'react';
import { ArrowRightLeft, PackagePlus } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { money } from '../data/selectors';
import { StockImportButton } from './StockImport';
import { Card, PageHeader, Pill, Tabs, Stat, Drawer } from './kit';

export function InventoryPage() {
  const { tt, lang, date } = useT(); const s = useStore(x => x);
  const [tab, setTab] = useState<'stock' | 'casings' | 'moves'>('stock');
  const [mv, setMv] = useState<{ priceItemId: string; from: string; to: string; qty: number } | null>(null);
  const locations = [...new Set(s.stock.map(x => x.location))];
  const tires = s.prices.filter(p => p.kind === 'tire');
  const level = (pid: string, loc: string) => s.stock.find(x => x.priceItemId === pid && x.location === loc);
  const value = s.stock.reduce((a, x) => a + x.qty * (s.prices.find(p => p.id === x.priceItemId)?.priceCents ?? 0), 0);
  const low = s.stock.filter(x => x.min > 0 && x.qty < x.min);
  const casingCredit = s.casings.filter(c => c.status === 'credited').reduce((a, c) => a + (c.creditCents ?? 0), 0);
  const casingPending = s.casings.filter(c => c.status !== 'credited' && c.status !== 'scrapped').length;
  return (
    <>
      <PageHeader title={tt('Inventory', 'Inventaire')} sub={tt('Tires in the shop and on every service truck, plus casings on their way to credit.', "Pneus à l'atelier et dans chaque camion, plus les carcasses en route vers un crédit.")}
        actions={<><StockImportButton /><button className="btn" onClick={() => setMv({ priceItemId: tires[0]?.id ?? '', from: 'Shop', to: locations.find(l => l !== 'Shop') ?? 'Shop', qty: 1 })}><ArrowRightLeft size={16} />{tt('Move stock', 'Déplacer du stock')}</button></>} />
      <div className="stats">
        <Stat label={tt('Stock value (at price list)', 'Valeur du stock (prix liste)')} value={money(value, lang)} />
        <Stat label={tt('Below minimum', 'Sous le minimum')} value={low.length} tone={low.length ? 'warn' : 'good'} />
        <Stat label={tt('Casings awaiting credit', 'Carcasses en attente')} value={casingPending} tone="info" />
        <Stat label={tt('Casing credits received', 'Crédits de carcasse reçus')} value={money(casingCredit, lang)} tone="good" />
      </div>
      <Tabs value={tab} onChange={setTab} items={[['stock', tt('Stock by location', 'Stock par emplacement')], ['casings', tt('Casings', 'Carcasses'), casingPending], ['moves', tt('Movements', 'Mouvements')]]} />
      {tab === 'stock' && <Card pad={false}><div className="tscroll" tabIndex={0}><table className="t">
        <thead><tr><th>{tt('Tire', 'Pneu')}</th><th>{tt('Size', 'Dimension')}</th>{locations.map(l => <th key={l} className="num">{l}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>{tires.map(p => (
          <tr key={p.id}><td><b>{p.description}</b><div className="muted small mono">{p.code}</div></td><td>{p.size}</td>
            {locations.map(l => { const x = level(p.id, l); const lowx = x && x.min > 0 && x.qty < x.min; return <td key={l} className="num"><span className={`qty ${lowx ? 'low' : ''}`}><button className="qbtn" onClick={() => actions.setStock(p.id, l, (x?.qty ?? 0) - 1)}>−</button>{x?.qty ?? 0}<button className="qbtn" onClick={() => actions.setStock(p.id, l, (x?.qty ?? 0) + 1)}>+</button></span>{x?.min ? <div className="muted small">min {x.min}</div> : null}</td>; })}
            <td className="num"><b>{s.stock.filter(x => x.priceItemId === p.id).reduce((a, x) => a + x.qty, 0)}</b></td>
          </tr>))}</tbody>
      </table></div>
        {low.length > 0 && <div className="reorder"><PackagePlus size={16} /><span>{tt('Suggested reorder:', 'Commande suggérée :')} {low.map(x => `${x.min - x.qty} × ${s.prices.find(p => p.id === x.priceItemId)?.size} (${x.location})`).join(' · ')}</span></div>}
      </Card>}
      {tab === 'casings' && <Card pad={false}><div className="tscroll" tabIndex={0}><table className="t">
        <thead><tr><th>{tt('Size', 'Dimension')}</th><th>{tt('From', 'Provenance')}</th><th>{tt('Status', 'Statut')}</th><th>{tt('Removed', 'Retirée')}</th><th>{tt('Retreader', 'Rechapeur')}</th><th className="num">{tt('Credit', 'Crédit')}</th><th /></tr></thead>
        <tbody>{[...s.casings].sort((a, b) => b.removedAt.localeCompare(a.removedAt)).slice(0, 120).map(c => (
          <tr key={c.id}><td>{c.size}</td><td>{s.fleets.find(f => f.id === c.fleetId)?.name} · {c.fromUnit}</td><td><Pill k={c.status} /></td><td>{date(c.removedAt)}</td><td>{c.retreader ?? '—'}</td><td className="num">{c.creditCents ? money(c.creditCents, lang, 2) : '—'}</td>
            <td className="num">{c.status === 'removed' && <button className="btn sm" onClick={() => actions.setCasing(c.id, { status: 'at_retreader', sentAt: new Date().toISOString(), retreader: 'Bandag Mississauga' })}>{tt('Send to retreader', 'Envoyer au rechapeur')}</button>}
              {c.status === 'at_retreader' && <button className="btn sm" onClick={() => actions.setCasing(c.id, { status: 'credited', creditedAt: new Date().toISOString(), creditCents: c.size === '295/75R22.5' ? 3500 : 4000 })}>{tt('Credit received', 'Crédit reçu')}</button>}</td>
          </tr>))}</tbody>
      </table></div></Card>}
      {tab === 'moves' && <Card pad={false}><table className="t"><thead><tr><th>{tt('When', 'Quand')}</th><th>{tt('Tire', 'Pneu')}</th><th>{tt('From', 'De')}</th><th>{tt('To', 'Vers')}</th><th className="num">{tt('Qty', 'Qté')}</th><th>{tt('Reason', 'Motif')}</th></tr></thead>
        <tbody>{[...s.moves].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80).map(m => <tr key={m.id}><td>{date(m.at)}</td><td>{s.prices.find(p => p.id === m.priceItemId)?.description}</td><td>{m.from ?? '—'}</td><td>{m.to ?? (m.reason === 'job' ? tt('Installed', 'Posé') : '—')}</td><td className="num">{Math.abs(m.qty)}</td><td>{m.reason === 'job' ? tt('Used on job', 'Utilisé sur un travail') : m.reason}</td></tr>)}</tbody></table></Card>}
      <Drawer open={!!mv} onClose={() => setMv(null)} title={tt('Move stock', 'Déplacer du stock')}>
        {mv && <form className="stack" onSubmit={e => { e.preventDefault(); if (mv.from !== mv.to && mv.qty > 0) { actions.transfer(mv.priceItemId, mv.from, mv.to, mv.qty); setMv(null); } }}>
          <label className="f">{tt('Tire', 'Pneu')}<select value={mv.priceItemId} onChange={e => setMv({ ...mv, priceItemId: e.target.value })}>{tires.map(p => <option key={p.id} value={p.id}>{p.description}</option>)}</select></label>
          <div className="grid2"><label className="f">{tt('From', 'De')}<select value={mv.from} onChange={e => setMv({ ...mv, from: e.target.value })}>{locations.map(l => <option key={l}>{l}</option>)}</select></label><label className="f">{tt('To', 'Vers')}<select value={mv.to} onChange={e => setMv({ ...mv, to: e.target.value })}>{locations.map(l => <option key={l}>{l}</option>)}</select></label></div>
          <label className="f">{tt('Quantity', 'Quantité')}<input type="number" min={1} value={mv.qty} onChange={e => setMv({ ...mv, qty: +e.target.value })} /></label>
          <button className="btn primary" type="submit">{tt('Move', 'Déplacer')}</button>
        </form>}
      </Drawer>
    </>
  );
}
