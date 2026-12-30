// National-account tab on a fleet: payment terms, billing style, contract prices and monthly statements.
import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { money } from '../data/selectors';
import { buildStatement, monthRange, statementCsv, termsDays } from '../domain/accounts';
import { downloadStatement } from '../domain/statementPdf';
import type { Fleet } from '../domain/types';
import { Card, Pill } from './kit';

const cents = (v: string) => { const n = Math.round(parseFloat(v.replace(/[^\d.]/g, '')) * 100); return Number.isFinite(n) && n >= 0 ? n : undefined; };

export function FleetAccount({ fleet }: { fleet: Fleet }) {
  const { tt, lang } = useT(); const s = useStore(x => x); const role = s.role;
  const canEdit = role === 'owner';   // app role 'owner' = office staff (owner or office member in hosted mode)
  const now = new Date();
  const [ym, setYm] = useState(() => { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const [q, setQ] = useState('');
  const [y, mo] = ym.split('-').map(Number);
  const [from, to] = monthRange(y, mo - 1);
  const st = useMemo(() => buildStatement(fleet, s.jobs, s.payments, from, to, lang === 'fr' ? 'fr' : 'en'), [fleet, s.jobs, s.payments, ym, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const period = from.toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', year: 'numeric' });
  const doc = () => ({ lang: (lang === 'fr' ? 'fr' : 'en') as 'en' | 'fr', company: { name: s.company?.name ?? '', address: s.company?.address, phone: s.company?.phone, email: s.company?.email, gst: s.company?.gstNumber }, fleet: { name: fleet.name, email: fleet.apEmail }, period, termsDays: termsDays(fleet), st });
  const save = (p: Partial<Fleet>) => actions.upsertFleet({ ...fleet, ...p });
  const setPrice = (id: string, v: string) => { const next = { ...(fleet.contractPrices ?? {}) }; const c = cents(v); if (v.trim() === '' || c === undefined) delete next[id]; else next[id] = c; save({ contractPrices: next }); };
  const items = s.prices.filter(p => p.kind !== 'credit' && (!q || `${p.code} ${p.description} ${p.size ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const nContract = Object.keys(fleet.contractPrices ?? {}).length;
  const months = Array.from({ length: 13 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const A = st.aging;
  return (
    <div className="grid-2">
      <Card title={tt('Statement', 'Relevé')} actions={<select value={ym} onChange={e => setYm(e.target.value)} aria-label={tt('Month', 'Mois')}>{months.map(m => <option key={m} value={m}>{new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', year: 'numeric' })}</option>)}</select>}>
        <div className="fa-kv"><span>{tt('Opening balance', "Solde d'ouverture")}</span><b>{money(st.openingCents, lang, 2)}</b></div>
        <div className="fa-kv"><span>{tt('Invoices this month', 'Factures du mois')}</span><b>{st.invoicesInPeriod} · {money(st.lines.reduce((a, l) => a + l.chargeCents, 0), lang, 2)}</b></div>
        <div className="fa-kv"><span>{tt('Payments this month', 'Paiements du mois')}</span><b>{money(st.lines.reduce((a, l) => a + l.creditCents, 0), lang, 2)}</b></div>
        <div className="fa-kv"><span>{tt('Balance owing', 'Solde dû')}</span><b>{money(st.closingCents, lang, 2)}</b></div>
        <div className="aging">
          {([[tt('Current', 'Courant'), A.current, ''], ['1-30', A.d1_30, ''], ['31-60', A.d31_60, 'warn'], ['61-90', A.d61_90, 'bad'], ['90+', A.d90, 'bad']] as const).map(([l, v, tone]) =>
            <div key={l} className={`aging-b ${v > 0 ? tone : ''}`}><span>{l}</span><b>{money(v, lang)}</b></div>)}
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => downloadStatement(doc(), 'pdf')}><FileDown size={16} />{tt('Statement PDF', 'Relevé PDF')}</button>
          <button className="btn" onClick={() => downloadStatement(doc(), 'csv', statementCsv(st))}><FileSpreadsheet size={16} />CSV</button>
        </div>
      </Card>
      <Card title={tt('Account terms', 'Conditions du compte')}>
        <div className="grid2">
          <label className="f">{tt('Payment terms (days)', 'Délai de paiement (jours)')}<input type="number" min={0} max={180} disabled={!canEdit} value={termsDays(fleet)} onChange={e => { const n = Math.max(0, Math.min(180, Math.round(+e.target.value || 0))); save({ termsDays: n }); }} /></label>
          <label className="f">{tt('Billing', 'Facturation')}<select disabled={!canEdit} value={fleet.billing ?? 'per_job'} onChange={e => save({ billing: e.target.value as Fleet['billing'] })}>
            <option value="per_job">{tt('Invoice each job', 'Facture par travail')}</option>
            <option value="monthly">{tt('Monthly statement (national account)', 'Relevé mensuel (compte national)')}</option>
          </select></label>
        </div>
        <p className="muted small">{fleet.billing === 'monthly' ? tt('Each job still gets its own invoice for the fleet’s records; you send one statement a month and they pay against it.', 'Chaque travail a sa facture; vous envoyez un relevé par mois et le client paie selon le relevé.') : tt('Each job is invoiced and due on its own.', 'Chaque travail est facturé et payable séparément.')}</p>
      </Card>
      <Card title={<>{tt('Contract prices', 'Prix contractuels')} {nContract > 0 && <Pill tone="blue">{nContract}</Pill>}</>} pad={false}>
        <div className="pad-s"><input placeholder={tt('Search items', 'Chercher un article')} value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="tscroll" tabIndex={0} style={{ maxHeight: 360 }}><table className="t"><thead><tr><th>{tt('Item', 'Article')}</th><th className="num">{tt('List', 'Liste')}</th><th className="num">{tt('This fleet', 'Cette flotte')}</th></tr></thead>
          <tbody>{items.map(p => { const c = fleet.contractPrices?.[p.id]; return <tr key={p.id}><td><span className="mono small">{p.code}</span> {p.description}</td><td className="num muted">{money(p.priceCents, lang, 2)}</td>
            <td className="num"><input key={`${p.id}-${c ?? 'x'}`} className="num" style={{ width: 96 }} inputMode="decimal" disabled={!canEdit} defaultValue={c !== undefined ? (c / 100).toFixed(2) : ''} placeholder={(p.priceCents / 100).toFixed(2)} onBlur={e => { if (e.target.value !== (c !== undefined ? (c / 100).toFixed(2) : '')) setPrice(p.id, e.target.value); }} aria-label={`${p.description} ${tt('contract price', 'prix contractuel')}`} /></td></tr>; })}</tbody></table></div>
        <p className="muted small pad-s">{tt('Leave blank to use the list price. New jobs for this fleet are priced from here automatically.', 'Laissez vide pour le prix de liste. Les nouveaux travaux de cette flotte utilisent ces prix automatiquement.')}</p>
      </Card>
    </div>
  );
}
