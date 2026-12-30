import { downloadInvoicePdf, toInvoiceDoc } from '../domain/invoiceDoc';
import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer, Mail, CheckCheck, Download, FileDown } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { aging, invStatus, jobTotal, money, type InvStatus } from '../data/selectors';
import { blockers, lineTotal, totals } from '../domain/invoice';
import { positionLabel } from '../domain/lines';
import { Card, PageHeader, Pill, Tabs, SearchBox, Stat, Empty } from './kit';
import { AccountingExport } from './AccountingExport';

export function InvoicesPage() {
  const { tt, lang, date } = useT(); const nav = useNavigate(); const s = useStore(x => x);
  const [sp, setSp] = useSearchParams(); const tab = (sp.get('f') ?? 'all') as InvStatus | 'all';
  const [q, setQ] = useState(''); const [picked, setPicked] = useState<string[]>([]);
  const fleet = (id?: string) => s.fleets.find(f => f.id === id);
  const rows = useMemo(() => s.jobs.map(j => ({ j, st: invStatus(j) })).filter(x => x.st && (tab === 'all' || x.st === tab) && (!q || `${x.j.invoiceNo} ${x.j.number} ${x.j.po} ${fleet(x.j.fleetId)?.name}`.toLowerCase().includes(q.toLowerCase()))), [s, tab, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const ag = aging(s);
  const c = (k: InvStatus) => s.jobs.filter(j => invStatus(j) === k).length;
  const approvable = picked.filter(id => { const j = s.jobs.find(x => x.id === id); return j && j.status === 'review' && !blockers(j, fleet(j.fleetId)).length; });
  const [exp, setExp] = useState(false);
  return (
    <>
      <PageHeader title={tt('Invoices', 'Factures')} sub={tt('Approve, send and collect. Every invoice carries the PO, unit and torque record.', 'Approuvez, envoyez et encaissez. Chaque facture porte le BC, l’unité et le registre de couple.')}
        actions={<><button className="btn" onClick={() => setExp(true)}><Download size={16} />{tt('Export for accounting', 'Exporter vers la comptabilité')}</button>{approvable.length > 0 && <button className="btn primary" onClick={() => { approvable.forEach(actions.approve); setPicked([]); }}><CheckCheck size={16} />{tt(`Approve ${approvable.length}`, `Approuver ${approvable.length}`)}</button>}</>} />
      <div className="stats">
        <Stat label={tt('Current', 'Courant')} value={money(ag.current, lang)} tone="good" />
        <Stat label={tt('1–30 days late', '1–30 jours de retard')} value={money(ag.d1_30, lang)} tone="warn" onClick={() => setSp({ f: 'overdue' })} />
        <Stat label={tt('31–60 days late', '31–60 jours de retard')} value={money(ag.d31_60, lang)} tone="bad" onClick={() => setSp({ f: 'overdue' })} />
        <Stat label={tt('Over 60 days', 'Plus de 60 jours')} value={money(ag.d61p, lang)} tone="bad" onClick={() => setSp({ f: 'overdue' })} />
      </div>
      <Tabs value={tab} onChange={v => setSp(v === 'all' ? {} : { f: v })} items={[['all', tt('All', 'Toutes')], ['to_approve', tt('To approve', 'À approuver'), c('to_approve')], ['approved', tt('Ready to send', 'Prêtes à envoyer'), c('approved')], ['sent', tt('Sent', 'Envoyées'), c('sent')], ['overdue', tt('Overdue', 'En retard'), c('overdue')], ['paid', tt('Paid', 'Payées'), c('paid')]]} />
      <div className="filters"><SearchBox value={q} onChange={setQ} placeholder={tt('Invoice, job, PO, fleet', 'Facture, travail, BC, flotte')} /></div>
      <Card pad={false}>
        {!rows.length ? <Empty title={tt('No invoices here', 'Aucune facture ici')} /> : <div className="tscroll" tabIndex={0}><table className="t">
          <thead><tr><th style={{ width: 32 }} /><th>{tt('Invoice', 'Facture')}</th><th>{tt('Status', 'Statut')}</th><th>{tt('Fleet', 'Flotte')}</th><th>PO</th><th>{tt('Approved', 'Approuvée')}</th><th>{tt('Due', 'Échéance')}</th><th className="num">Total</th></tr></thead>
          <tbody>{rows.slice(0, 250).map(({ j, st }) => (
            <tr key={j.id} className="click" onClick={() => nav(j.invoiceNo ? `/jobs/${j.id}/invoice` : `/jobs/${j.id}`)}>
              <td onClick={e => e.stopPropagation()}>{st === 'to_approve' && <input type="checkbox" aria-label={`${tt('Select', 'Sélectionner')} ${j.invoiceNo ?? j.number}`} checked={picked.includes(j.id)} onChange={e => setPicked(p => e.target.checked ? [...p, j.id] : p.filter(x => x !== j.id))} />}</td>
              <td className="mono">{j.invoiceNo ?? <span className="muted">{tt('Job', 'Travail')} {j.number}</span>}</td><td><Pill k={st!} /></td><td>{fleet(j.fleetId)?.name}<div className="muted small">{j.unit}</div></td>
              <td className="mono small">{j.po || <span className="red-t">{fleet(j.fleetId)?.poRequired ? tt('missing', 'manquant') : '—'}</span>}</td>
              <td>{date(j.approvedAt)}</td><td>{date(j.dueAt)}</td><td className="num">{money(jobTotal(j), lang, 2)}</td>
            </tr>))}</tbody>
        </table></div>}
      </Card>
      <AccountingExport open={exp} onClose={() => setExp(false)} />
    </>
  );
}

export function InvoiceView() {
  const { id } = useParams(); const { tt, lang, date } = useT();
  const s = useStore(x => x);
  const job = s.jobs.find(j => j.id === id || String(j.number) === id); const company = s.company;
  if (!job || !company) return <Empty title="Not found" />;
  const fleet = s.fleets.find(f => f.id === job.fleetId); const tot = totals(job); const st = invStatus(job);
  const subject = encodeURIComponent(`${tt('Invoice', 'Facture')} ${job.invoiceNo ?? ''} · ${company.name} · ${tt('Unit', 'Unité')} ${job.unit ?? ''} · PO ${job.po ?? ''}`);
  return (
    <>
      <div className="row no-print" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
        <Link className="crumb" to={`/jobs/${job.id}`}><ArrowLeft size={14} />{tt('Job', 'Travail')} {job.number}</Link>
        <div className="row">{st && <Pill k={st} />}{fleet?.apEmail && <a className="btn" href={`mailto:${fleet.apEmail}?subject=${subject}`}><Mail size={16} />{tt('Email to fleet', 'Envoyer à la flotte')}</a>}{job.payUrl && !job.paidAt && <a className="btn" href={job.payUrl} target="_blank" rel="noreferrer">{tt('Pay by card', 'Payer par carte')}</a>}<button className="btn" onClick={() => print()}><Printer size={16} />{tt('Print', 'Imprimer')}</button><button className="btn primary" onClick={() => void downloadInvoicePdf(toInvoiceDoc(job, company, fleet, lang === 'fr' ? 'fr' : 'en', s.payments, job.paidAt ? undefined : job.payUrl), `${job.invoiceNo ?? `job-${job.number}`}.pdf`)}><FileDown size={16} />{tt('Download PDF', 'Télécharger le PDF')}</button></div>
      </div>
      <div className="invoice">
        <div className="hdr">
          <div><div className="inv-logo">TreadFleet</div><h1>{company.name}</h1><div>{company.address}</div><div>{company.phone} · {company.email}</div>{company.gstNumber && <div>{tt('GST/HST reg.', 'TPS/TVH n°')} {company.gstNumber}</div>}{company.qstNumber && <div>TVQ/QST {company.qstNumber}</div>}</div>
          <div style={{ textAlign: 'right' }}><h1 style={{ fontSize: 22 }}>{tt('Invoice', 'Facture')} {job.invoiceNo ?? tt('(draft)', '(brouillon)')}</h1><div>{tt('Date', 'Date')} : {date(job.approvedAt ?? job.createdAt, { dateStyle: 'long' })}</div>{job.dueAt && <div>{tt('Due', 'Échéance')} : {date(job.dueAt, { dateStyle: 'long' })}</div>}<div>{tt('Job', 'Travail')} : {job.number}</div></div>
        </div>
        <div className="inv-parties">
          <div><b>{tt('Bill to', 'Facturer à')}</b><div>{fleet?.name}</div><div>{fleet?.apEmail}</div></div>
          <div style={{ textAlign: 'right' }}><div><b>{tt('Unit', 'Unité')}:</b> {job.unit || '—'}</div><div><b>PO:</b> {job.po || '—'}</div><div><b>{tt('Location', 'Lieu')}:</b> {job.location || '—'}</div><div><b>{tt('Technician', 'Technicien')}:</b> {job.techName}</div></div>
        </div>
        <table><thead><tr><th>{tt('Item', 'Article')}</th><th className="num">{tt('Qty', 'Qté')}</th><th className="num">{tt('Price', 'Prix')}</th><th className="num">{tt('Amount', 'Montant')}</th></tr></thead>
          <tbody>{job.lines.map(l => <tr key={l.id}><td>{l.description}</td><td className="num">{l.qty}</td><td className="num">{money(l.unitPriceCents, lang, 2)}</td><td className="num">{money(lineTotal(l.qty, l.unitPriceCents), lang, 2)}</td></tr>)}</tbody></table>
        <div className="totals"><span>{tt('Subtotal', 'Sous-total')}</span><b>{money(tot.subtotalCents, lang, 2)}</b>{tot.taxes.map(x => <Fragment key={x.code}><span>{x.label}</span><b>{money(x.amountCents, lang, 2)}</b></Fragment>)}<span className="g">Total</span><b className="g">{money(tot.totalCents, lang, 2)}</b></div>
        {job.torque.length > 0 && <div className="tq"><b>{tt('Torque record', 'Registre de couple')}</b><table><thead><tr><th>{tt('Position', 'Position')}</th><th className="num">ft-lb</th><th>{tt('Pattern', 'Séquence')}</th><th>{tt('Technician', 'Technicien')}</th><th>{tt('Re-torque', 'Resserrage')}</th></tr></thead><tbody>{job.torque.map((r, i) => <tr key={i}><td>{positionLabel(r.position, lang)}</td><td className="num">{r.valueFtLb}</td><td>{r.pattern}</td><td>{r.techName}</td><td>{r.retorqueConfirmedAt ? tt('confirmed', 'confirmé') : tt(`due at ${r.retorqueDueKm} km`, `à ${r.retorqueDueKm} km`)}</td></tr>)}</tbody></table></div>}
        {job.signature && <div className="foot">{tt('Signed by', 'Signé par')} {job.signature.name}, {date(job.signature.at, { dateStyle: 'medium' })}</div>}
        <div className="foot">{tt('Thank you for your business. Please quote the invoice number with payment.', 'Merci de votre confiance. Veuillez indiquer le numéro de facture avec le paiement.')}</div>
      </div>
    </>
  );
}
