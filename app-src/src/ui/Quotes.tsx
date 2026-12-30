// Quotes (estimates): priced only from the company's list, sent to the fleet's portal for approval, then turned into a job.
import { Fragment, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Send, Wrench, Trash2, Printer, FileText } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { totals, lineTotal } from '../domain/invoice';
import { uid } from '../domain/lines';
import { money } from '../data/selectors';
import type { Quote } from '../domain/fleet';
import { Card, PageHeader, Tabs, Empty, Drawer } from './kit';

const QTONE: Record<Quote['status'], string> = { draft: 'grey', sent: 'amber', approved: 'green', declined: 'red' };
export function QuotePill({ q }: { q: Quote }) {
  const { tt } = useT();
  const label = { draft: tt('Draft', 'Brouillon'), sent: tt('Waiting for fleet', 'En attente de la flotte'), approved: tt('Approved', 'Approuvé'), declined: tt('Declined', 'Refusé') }[q.status];
  return <span className={`pill ${QTONE[q.status]}`}>{q.status === 'approved' && q.jobId ? tt('Approved · job created', 'Approuvé · travail créé') : label}</span>;
}

export function QuotesPage() {
  const { tt, lang, date } = useT(); const nav = useNavigate();
  const s = useStore(x => x);
  const [tab, setTab] = useState<'all' | Quote['status']>('all');
  const [open, setOpen] = useState(false);
  const list = s.quotes.filter(q => tab === 'all' || q.status === tab);
  const fleet = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '—';
  const sum = (st: Quote['status']) => s.quotes.filter(q => q.status === st).reduce((a, q) => a + totals(q).totalCents, 0);
  const won = s.quotes.filter(q => q.status === 'approved').length, decided = s.quotes.filter(q => q.status === 'approved' || q.status === 'declined').length;
  return (
    <>
      <PageHeader title={tt('Quotes', 'Devis')} sub={tt('Price work before you do it. Fleets approve in their portal; approved quotes become jobs in one click.', 'Chiffrez avant de faire. Les flottes approuvent dans leur portail; un devis approuvé devient un travail en un clic.')}
        actions={<button className="btn primary" onClick={() => setOpen(true)}><Plus size={16} />{tt('New quote', 'Nouveau devis')}</button>} />
      <div className="stats">
        <div className="stat"><div className="stat-l">{tt('Waiting for fleets', 'En attente des flottes')}</div><div className="stat-v">{money(sum('sent'), lang)}</div><div className="stat-s">{s.quotes.filter(q => q.status === 'sent').length} {tt('quotes', 'devis')}</div></div>
        <div className="stat good"><div className="stat-l">{tt('Approved', 'Approuvés')}</div><div className="stat-v">{money(sum('approved'), lang)}</div><div className="stat-s">{tt('win rate', 'taux de succès')} {decided ? Math.round((won / decided) * 100) : 0}%</div></div>
        <div className="stat"><div className="stat-l">{tt('Drafts', 'Brouillons')}</div><div className="stat-v">{s.quotes.filter(q => q.status === 'draft').length}</div><div className="stat-s">{tt('not sent yet', 'pas encore envoyés')}</div></div>
      </div>
      <Card pad={false}>
        <Tabs value={tab} onChange={setTab} items={[['all', tt('All', 'Tous'), s.quotes.length], ['draft', tt('Draft', 'Brouillon')], ['sent', tt('Waiting', 'En attente')], ['approved', tt('Approved', 'Approuvés')], ['declined', tt('Declined', 'Refusés')]]} />
        {!list.length ? <Empty icon={<FileText size={28} />} title={tt('No quotes here', 'Aucun devis')}>{tt('Create one from the price list, or from a defect found on a job.', 'Créez-en un depuis la liste de prix ou un défaut trouvé sur un travail.')}</Empty> : (
          <div className="tscroll" tabIndex={0}><table className="t">
            <thead><tr><th>#</th><th>{tt('Quote', 'Devis')}</th><th>{tt('Fleet', 'Flotte')}</th><th>{tt('Unit', 'Unité')}</th><th>{tt('Status', 'Statut')}</th><th>{tt('Created', 'Créé')}</th><th className="num">Total</th></tr></thead>
            <tbody>{list.map(q => <tr key={q.id} className="click" onClick={() => nav(`/quotes/${q.id}`)}><td className="mono">Q-{q.number}</td><td><b>{q.title || tt('(untitled)', '(sans titre)')}</b></td><td>{fleet(q.fleetId)}</td><td>{q.unit ?? '—'}</td><td><QuotePill q={q} /></td><td>{date(q.createdAt)}</td><td className="num">{money(totals(q).totalCents, lang, 2)}</td></tr>)}</tbody>
          </table></div>
        )}
      </Card>
      <NewQuote open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function NewQuote({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tt } = useT(); const nav = useNavigate(); const s = useStore(x => x);
  const [fleetId, setFleet] = useState(''); const [unitId, setUnit] = useState(''); const [title, setTitle] = useState('');
  const units = s.units.filter(u => u.fleetId === fleetId);
  return (
    <Drawer open={open} onClose={onClose} title={tt('New quote', 'Nouveau devis')}>
      <form className="stack" onSubmit={e => { e.preventDefault(); const u = s.units.find(x => x.id === unitId); const id = actions.createQuote({ fleetId: fleetId || undefined, unitId: u?.id, unit: u?.number, title, validDays: 30 }); onClose(); nav(`/quotes/${id}`); }}>
        <label className="f">{tt('What is the work?', 'Quel est le travail ?')}<input required value={title} onChange={e => setTitle(e.target.value)} placeholder={tt('e.g. Replace 4 drive tires below 5/32', 'ex. Remplacer 4 pneus moteurs sous 5/32')} /></label>
        <label className="f">{tt('Fleet', 'Flotte')}<select required value={fleetId} onChange={e => { setFleet(e.target.value); setUnit(''); }}><option value="">—</option>{s.fleets.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label className="f">{tt('Unit (optional)', 'Unité (facultatif)')}<select value={unitId} onChange={e => setUnit(e.target.value)}><option value="">—</option>{units.map(u => <option key={u.id} value={u.id}>{u.number} · {u.make}</option>)}</select></label>
        <button className="btn primary" type="submit">{tt('Create and add lines', 'Créer et ajouter des lignes')}</button>
      </form>
    </Drawer>
  );
}

export function QuoteDetail() {
  const { id } = useParams(); const { tt, lang, date } = useT(); const nav = useNavigate();
  const s = useStore(x => x); const q = s.quotes.find(x => x.id === id);
  const [pick, setPick] = useState('');
  if (!q) return <Empty title={tt('Quote not found', 'Devis introuvable')}><Link to="/quotes">{tt('Back to quotes', 'Retour aux devis')}</Link></Empty>;
  const locked = q.status !== 'draft';
  const fleet = s.fleets.find(f => f.id === q.fleetId); const tot = totals(q);
  const setLine = (lid: string, p: Partial<Quote['lines'][number]>) => actions.updateQuote(q.id, { lines: q.lines.map(l => (l.id === lid ? { ...l, ...p } : l)) });
  return (
    <>
      <PageHeader crumbs={<Link to="/quotes" className="crumb no-print"><ArrowLeft size={14} />{tt('Quotes', 'Devis')}</Link>}
        title={<span className="row tight">Q-{q.number}<QuotePill q={q} /></span>} sub={<>{fleet?.name ?? '—'}{q.unit ? ` · ${tt('Unit', 'Unité')} ${q.unit}` : ''} · {tt('created', 'créé')} {date(q.createdAt)}{q.sentAt ? ` · ${tt('sent', 'envoyé')} ${date(q.sentAt)}` : ''}</>}
        actions={<div className="row no-print">
          <button className="btn" onClick={() => print()}><Printer size={16} />{tt('Print / PDF', 'Imprimer / PDF')}</button>
          {q.status === 'draft' && <button className="btn" onClick={() => { actions.deleteQuote(q.id); nav('/quotes'); }}><Trash2 size={16} />{tt('Delete', 'Supprimer')}</button>}
          {q.status === 'draft' && <button className="btn primary" disabled={!q.lines.length || !q.fleetId} onClick={() => actions.sendQuote(q.id)}><Send size={16} />{tt('Send to fleet portal', 'Envoyer au portail de la flotte')}</button>}
          {q.status === 'sent' && <button className="btn" onClick={() => actions.updateQuote(q.id, { status: 'draft', sentAt: undefined })}>{tt('Withdraw and edit', 'Retirer et modifier')}</button>}
          {q.status === 'approved' && !q.jobId && <button className="btn primary" onClick={() => { const j = actions.quoteToJob(q.id); if (j) nav(`/jobs/${j}`); }}><Wrench size={16} />{tt('Create job', 'Créer le travail')}</button>}
          {q.jobId && <Link className="btn" to={`/jobs/${q.jobId}`}><Wrench size={16} />{tt('Open job', 'Ouvrir le travail')}</Link>}
        </div>} />
      {q.status === 'sent' && <div className="banner info no-print">{tt(`Waiting for ${fleet?.name}. They see it under Approvals in their portal and can approve, decline or ask a question.`, `En attente de ${fleet?.name}. La flotte le voit dans Approbations de son portail.`)}</div>}
      {q.status === 'declined' && <div className="banner bad">{tt('Declined', 'Refusé')} {q.decidedBy ? `· ${q.decidedBy}` : ''}{q.decisionNote ? ` · “${q.decisionNote}”` : ''}</div>}
      {q.status === 'approved' && <div className="banner good">{tt('Approved by', 'Approuvé par')} {q.decidedBy} · {date(q.decidedAt)}</div>}
      <div className="grid-job">
        <Card title={tt('Lines', 'Lignes')}>
          {!locked && <label className="f" style={{ marginBottom: 10 }}>{tt('Title', 'Titre')}<input value={q.title} onChange={e => actions.updateQuote(q.id, { title: e.target.value })} /></label>}
          <div className="tscroll" tabIndex={0}><table className="t">
            <thead><tr><th>{tt('Item', 'Article')}</th><th className="num" style={{ width: 90 }}>{tt('Qty', 'Qté')}</th><th className="num" style={{ width: 120 }}>{tt('Price', 'Prix')}</th><th className="num" style={{ width: 120 }}>{tt('Amount', 'Montant')}</th>{!locked && <th style={{ width: 40 }} />}</tr></thead>
            <tbody>{q.lines.map(l => <tr key={l.id}>
              <td>{locked ? l.description : <input value={l.description} onChange={e => setLine(l.id, { description: e.target.value })} />}</td>
              <td className="num">{locked ? l.qty : <input type="number" step="0.25" value={l.qty} onChange={e => setLine(l.id, { qty: +e.target.value })} />}</td>
              <td className="num">{money(l.unitPriceCents, lang, 2)}</td>
              <td className="num">{money(lineTotal(l.qty, l.unitPriceCents), lang, 2)}</td>
              {!locked && <td><button className="icon-btn" aria-label="Delete" onClick={() => actions.updateQuote(q.id, { lines: q.lines.filter(x => x.id !== l.id) })}><Trash2 size={15} /></button></td>}
            </tr>)}</tbody>
          </table></div>
          {!q.lines.length && <p className="muted">{tt('Add lines from your price list below.', 'Ajoutez des lignes depuis votre liste de prix.')}</p>}
          {!locked && <div className="row no-print" style={{ marginTop: 12 }}>
            <select value={pick} onChange={e => setPick(e.target.value)} style={{ maxWidth: 380 }}><option value="">{tt('Add from price list…', 'Ajouter depuis la liste…')}</option>{s.prices.map(p => <option key={p.id} value={p.id}>{p.description} · {money(p.priceCents, lang, 2)}</option>)}</select>
            <button className="btn sm" disabled={!pick} onClick={() => { const p = s.prices.find(x => x.id === pick)!; actions.updateQuote(q.id, { lines: [...q.lines, { id: uid('ln'), priceItemId: p.id, description: p.description, qty: 1, unitPriceCents: p.kind === 'credit' ? -p.priceCents : p.priceCents, taxable: p.taxable }] }); setPick(''); }}><Plus size={14} />{tt('Add', 'Ajouter')}</button>
          </div>}
        </Card>
        <div className="col">
          <Card title={tt('Totals', 'Totaux')}>
            <div className="totals"><span>{tt('Subtotal', 'Sous-total')}</span><b>{money(tot.subtotalCents, lang, 2)}</b>{tot.taxes.map(x => <Fragment key={x.code}><span>{x.label}</span><b>{money(x.amountCents, lang, 2)}</b></Fragment>)}<span className="g">Total</span><b className="g">{money(tot.totalCents, lang, 2)}</b></div>
            <p className="muted small">{tt(`Valid ${q.validDays ?? 30} days. Taxes for ${q.province}.`, `Valide ${q.validDays ?? 30} jours. Taxes : ${q.province}.`)}</p>
          </Card>
          <Card title={tt('Details', 'Détails')}>
            <div className="kv"><span>{tt('Fleet', 'Flotte')}</span><b>{fleet?.name ?? '—'}</b><span>{tt('Contact', 'Contact')}</span><b>{fleet?.contact ?? '—'}</b><span>PO</span>{locked ? <b>{q.po || '—'}</b> : <input value={q.po ?? ''} onChange={e => actions.updateQuote(q.id, { po: e.target.value })} placeholder={fleet?.notes} />}<span>{tt('Unit', 'Unité')}</span><b>{q.unit ?? '—'}</b></div>
          </Card>
        </div>
      </div>
    </>
  );
}
