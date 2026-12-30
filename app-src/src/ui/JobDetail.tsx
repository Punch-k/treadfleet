import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Send, Receipt, FileText, MapPin, Phone, CircleDollarSign, Mic, AlertTriangle, Trash2 } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { blockers, BLOCKER_TEXT, lineTotal, totals } from '../domain/invoice';
import { linesFromExtraction, positionLabel, uid } from '../domain/lines';
import { priceFor, priceListFor } from '../domain/accounts';
import { TextButtons } from './Texts';
import { torqueFromExtraction, DEFAULT_RETORQUE_KM } from '../domain/torque';
import { checkTorque } from '../domain/specs';
import { localExtract } from '../domain/localExtract';
import { posKey } from '../domain/fleet';
import type { JobLine, TorqueRecord } from '../domain/types';
import { invStatus, money } from '../data/selectors';
import { Card, PageHeader, Pill, Tabs, Avatar, Tread, Empty } from './kit';
import { WheelDiagram, TreadLegend } from './WheelDiagram';

function Highlighted({ text, quotes }: { text: string; quotes: string[] }) {
  const qs = quotes.filter(q => q && q.length > 1 && text.includes(q)).sort((a, b) => b.length - a.length);
  const parts: Array<string | { m: string }> = [text];
  for (const q of qs) for (let i = 0; i < parts.length; i++) {
    const p = parts[i]; if (typeof p !== 'string') continue; const k = p.indexOf(q); if (k < 0) continue;
    parts.splice(i, 1, p.slice(0, k), { m: q }, p.slice(k + q.length)); i++;
  }
  return <>{parts.map((p, i) => (typeof p === 'string' ? p : <mark key={i}>{p.m}</mark>))}</>;
}

export function JobDetail() {
  const { id } = useParams(); const nav = useNavigate(); const { tt, lang, date, time, ago } = useT(); const st = useStatus();
  const s = useStore(x => x);
  const job = s.jobs.find(j => j.id === id || String(j.number) === id);
  const [tab, setTab] = useState<'overview' | 'lines' | 'tires' | 'photos' | 'history'>('overview');
  const [pick, setPick] = useState(''); const [selPos, setSelPos] = useState<string | undefined>();
  const fleet = s.fleets.find(f => f.id === job?.fleetId);
  const unit = s.units.find(u => u.id === job?.unitId) ?? s.units.find(u => u.fleetId === job?.fleetId && u.number === job?.unit);
  const b = useMemo(() => (job ? blockers(job, fleet) : []), [job, fleet]);
  if (!job) return <Empty title={tt('Job not found', 'Travail introuvable')}><Link to="/jobs">{tt('Back to jobs', 'Retour aux travaux')}</Link></Empty>;
  const frozen = ['approved', 'sent', 'closed'].includes(job.status);
  const tot = totals(job); const inv = invStatus(job);
  const tech = s.techs.find(t => t.name === job.techName);
  const setLine = (lid: string, p: Partial<JobLine>) => actions.setLines(job.id, job.lines.map(l => (l.id === lid ? { ...l, ...p } : l)));
  const setTq = (i: number, p: Partial<TorqueRecord>) => actions.setTorque(job.id, job.torque.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const quotes = [...Object.values(job.extracted?.evidence ?? {}), ...job.lines.map(l => l.evidence ?? '')];
  const reread = () => { if (!job.transcript) return; const x = localExtract(job.transcript); actions.updateJob(job.id, { extracted: x, unit: job.unit || x.unit, lines: linesFromExtraction(x, priceListFor(s.prices, s.fleets.find(f => f.id === job.fleetId)), lang), torque: torqueFromExtraction(x, job.techName, new Date().toISOString(), s.company?.retorqueKm ?? DEFAULT_RETORQUE_KM), status: 'review' }, 're-read voice note'); };
  const torqueKeys = job.torque.map(t => posKey(t.position));

  return (
    <>
      <PageHeader crumbs={<Link to="/jobs" className="crumb"><ArrowLeft size={14} />{tt('Jobs', 'Travaux')}</Link>}
        title={<span className="row tight">{tt('Job', 'Travail')} {job.number}<Pill k={job.status} />{job.priority === 'urgent' && !frozen && <Pill k="urgent" />}{inv === 'overdue' && <Pill k="overdue" />}</span>}
        sub={<>{st(job.type)} · {fleet?.name ?? '—'}{job.unit ? ` · ${tt('Unit', 'Unité')} ${job.unit}` : ''} · {job.location || '—'}</>}
        actions={<>
          {job.fleetId && <button className="btn" title={tt('Price follow-up work found on this job and send it to the fleet for approval', 'Chiffrer un travail de suivi et l’envoyer à la flotte')} onClick={() => { const q = actions.createQuote({ fleetId: job.fleetId, unitId: unit?.id, unit: job.unit, po: job.po, fromJobId: job.id, title: tt(`Follow-up from job ${job.number}`, `Suivi du travail ${job.number}`), validDays: 30 }); nav(`/quotes/${q}`); }}><FileText size={16} />{tt('Quote follow-up', 'Devis de suivi')}</button>}
          {job.invoiceNo && <Link className="btn" to={`/jobs/${job.id}/invoice`}><Receipt size={16} />{job.invoiceNo}</Link>}
          {!frozen && job.lines.length > 0 && <button className="btn primary" disabled={b.length > 0} title={b.map(x => BLOCKER_TEXT[x][lang]).join('\n')} onClick={() => actions.approve(job.id)}><Check size={16} />{tt('Approve invoice', 'Approuver la facture')}</button>}
          {job.status === 'approved' && <button className="btn dark" onClick={() => actions.markSent(job.id)}><Send size={16} />{tt('Send to fleet', 'Envoyer à la flotte')}</button>}
          {(inv === 'sent' || inv === 'overdue') && <button className="btn" onClick={() => actions.recordPayment({ jobId: job.id, at: new Date().toISOString(), amountCents: tot.totalCents, method: 'eft' })}><CircleDollarSign size={16} />{tt('Record payment', 'Inscrire le paiement')}</button>}
        </>} />

      {!frozen && <div className="row tight" style={{ marginBottom: 8 }}><TextButtons jobId={job.id} to="tech" kinds={['dispatch']} /><TextButtons jobId={job.id} to="fleet" kinds={['on_the_way', 'done']} /></div>}
      {frozen && job.torque.length > 0 && <div className="row tight" style={{ marginBottom: 8 }}><TextButtons jobId={job.id} to="fleet" kinds={['retorque']} /></div>}
      <Tabs value={tab} onChange={setTab} items={[['overview', tt('Overview', 'Aperçu')], ['lines', tt('Invoice lines', 'Lignes de facture'), job.lines.length], ['tires', tt('Tires & torque', 'Pneus et couple'), job.torque.length], ['photos', tt('Photos & sign-off', 'Photos et signature'), job.photos.length], ['history', tt('History', 'Historique')]]} />

      {tab === 'overview' && (
        <div className="grid-job">
          <div className="col">
            {!frozen && job.lines.length > 0 && (
              <Card className={b.length ? 'warn-card' : 'ok-card'}>
                {b.length ? <><h2 className="row tight"><AlertTriangle size={18} />{tt('Before you can approve', 'Avant d’approuver')}</h2><ul className="blockers">{b.map(x => <li key={x}>{BLOCKER_TEXT[x][lang]}</li>)}</ul></>
                  : <h2 className="row tight" style={{ margin: 0 }}><Check size={18} />{tt(`Ready to approve · ${money(tot.totalCents, lang, 2)}`, `Prête à approuver · ${money(tot.totalCents, lang, 2)}`)}</h2>}
              </Card>
            )}
            <Card title={tt('Job details', 'Détails')}>
              <div className="grid3">
                <label className="f">{tt('Fleet', 'Flotte')}<select disabled={frozen} value={job.fleetId ?? ''} onChange={e => actions.updateJob(job.id, { fleetId: e.target.value || undefined })}><option value="">—</option>{s.fleets.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
                <label className="f">{tt('Unit', 'Unité')}<input disabled={frozen} value={job.unit ?? ''} onChange={e => actions.updateJob(job.id, { unit: e.target.value, unitId: s.units.find(u => u.fleetId === job.fleetId && u.number === e.target.value)?.id })} /></label>
                <label className="f">PO{fleet?.poRequired ? ' *' : ''}<input disabled={frozen} value={job.po ?? ''} onChange={e => actions.updateJob(job.id, { po: e.target.value })} placeholder={fleet?.notes} /></label>
                <label className="f">{tt('Technician', 'Technicien')}<select disabled={frozen} value={job.techName ?? ''} onChange={e => actions.assign(job.id, e.target.value || undefined)}><option value="">{tt('Unassigned', 'Non assigné')}</option>{s.techs.map(t => <option key={t.id}>{t.name}</option>)}</select></label>
                <label className="f">{tt('Priority', 'Priorité')}<select disabled={frozen} value={job.priority ?? 'normal'} onChange={e => actions.updateJob(job.id, { priority: e.target.value as 'urgent' })}>{(['urgent', 'high', 'normal'] as const).map(p => <option key={p} value={p}>{st(p)}</option>)}</select></label>
                <label className="f">{tt('Location', 'Lieu')}<input disabled={frozen} value={job.location ?? ''} onChange={e => actions.updateJob(job.id, { location: e.target.value })} /></label>
              </div>
              <div className="meta-row">
                <span><b>{tt('Scheduled', 'Planifié')}</b>{date(job.scheduledAt)} {time(job.scheduledAt)}</span>
                <span><b>{tt('Completed', 'Terminé')}</b>{job.completedAt ? `${date(job.completedAt)} ${time(job.completedAt)}` : '—'}</span>
                <span><b>{tt('Invoice', 'Facture')}</b>{job.invoiceNo ?? '—'}{inv && <> · <Pill k={inv} /></>}</span>
                {job.dueAt && <span><b>{tt('Due', 'Échéance')}</b>{date(job.dueAt)}</span>}
              </div>
              {tech && <div className="row" style={{ marginTop: 12 }}><Avatar name={tech.name} color={tech.color} /><span><b>{tech.name}</b> · {tech.truck}</span><a className="btn sm ghost" href={`tel:${tech.phone}`}><Phone size={14} />{tech.phone}</a>{job.location && <a className="btn sm ghost" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${encodeURIComponent(job.location)}`}><MapPin size={14} />{tt('Map', 'Carte')}</a>}</div>}
            </Card>
          </div>
          <div className="col">
            <Card title={<span className="row tight"><Mic size={16} />{tt('Voice note', 'Note vocale')}</span>} actions={job.transcript && !frozen ? <button className="btn ghost sm" onClick={reread}>{tt('Read again', 'Relire')}</button> : undefined}>
              {job.transcript ? <div className="transcript"><Highlighted text={job.transcript} quotes={quotes} /></div> : <p className="muted" style={{ margin: 0 }}>{tt('No voice note yet. The technician records it from the tech app.', "Pas encore de note vocale. Le technicien l'enregistre dans l'appli.")}</p>}
              {job.extracted && job.extracted.wheels.length > 0 && (
                <table className="t" style={{ marginTop: 10 }}><tbody>{job.extracted.wheels.map((w, i) => <tr key={i}><td>{positionLabel(w.position, lang)}</td><td>{w.removedTread32 != null ? <Tread v={w.removedTread32} /> : ''}</td><td>{w.installedSize ?? ''}</td><td className="num">{w.torqueFtLb ? `${w.torqueFtLb} ft-lb` : ''}</td></tr>)}</tbody></table>
              )}
            </Card>
            <Card title={tt('Totals', 'Totaux')}>
              <div className="totals"><span>{tt('Subtotal', 'Sous-total')}</span><b>{money(tot.subtotalCents, lang, 2)}</b>{tot.taxes.map(x => <Fragment key={x.code}><span>{x.label}</span><b>{money(x.amountCents, lang, 2)}</b></Fragment>)}<span className="g">Total</span><b className="g">{money(tot.totalCents, lang, 2)}</b></div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'lines' && (
        <Card title={tt('Invoice lines', 'Lignes de facture')} actions={frozen ? <Pill k="approved">{tt('Locked', 'Verrouillée')} · {job.invoiceNo}</Pill> : undefined} className="lines">
          <div className="tscroll" tabIndex={0}><table className="t">
            <thead><tr><th>{tt('Item', 'Article')}</th><th className="num" style={{ width: 90 }}>{tt('Qty', 'Qté')}</th><th className="num" style={{ width: 130 }}>{tt('Price', 'Prix')}</th><th className="num" style={{ width: 120 }}>{tt('Amount', 'Montant')}</th><th style={{ width: 44 }} /></tr></thead>
            <tbody>{job.lines.map(l => (
              <tr key={l.id}>
                <td><input disabled={frozen} value={l.description} onChange={e => setLine(l.id, { description: e.target.value })} />
                  {l.evidence && <span className="ev">{tt('from', 'source')} “{l.evidence}”</span>}
                  {l.needsReview && !frozen && <span className="flag">{tt('Check this line', 'Vérifiez cette ligne')} · <button className="link-btn" onClick={() => setLine(l.id, { needsReview: false })}>{tt('mark checked', 'marquer vérifiée')}</button></span>}</td>
                <td className="num"><input disabled={frozen} type="number" step="0.25" value={l.qty} onChange={e => setLine(l.id, { qty: +e.target.value })} /></td>
                <td className="num"><input disabled={frozen} type="number" step="0.01" value={(l.unitPriceCents / 100).toFixed(2)} onChange={e => setLine(l.id, { unitPriceCents: Math.round(+e.target.value * 100) })} /></td>
                <td className="num">{money(lineTotal(l.qty, l.unitPriceCents), lang, 2)}</td>
                <td>{!frozen && <button className="icon-btn" aria-label="Delete" onClick={() => actions.setLines(job.id, job.lines.filter(x => x.id !== l.id))}><Trash2 size={15} /></button>}</td>
              </tr>))}</tbody>
          </table></div>
          {!job.lines.length && <p className="muted">{tt('No lines yet. They appear when the technician records the job, or add them from the price list.', "Aucune ligne. Elles apparaissent quand le technicien enregistre le travail, ou ajoutez-les depuis la liste de prix.")}</p>}
          {!frozen && <div className="row" style={{ marginTop: 12 }}>
            <select value={pick} onChange={e => setPick(e.target.value)} style={{ maxWidth: 360 }}><option value="">{tt('Add from price list…', 'Ajouter depuis la liste…')}</option>{s.prices.map(p => <option key={p.id} value={p.id}>{p.description} · {money(p.priceCents, lang, 2)}</option>)}</select>
            <button className="btn sm" disabled={!pick} onClick={() => { const p = s.prices.find(x => x.id === pick)!; actions.setLines(job.id, [...job.lines, { id: uid('ln'), priceItemId: p.id, description: p.description, qty: 1, unitPriceCents: (p.kind === 'credit' ? -1 : 1) * priceFor(p, s.fleets.find(f => f.id === job.fleetId)), taxable: p.taxable }]); setPick(''); }}>{tt('Add', 'Ajouter')}</button>
          </div>}
          <div className="totals"><span>{tt('Subtotal', 'Sous-total')}</span><b>{money(tot.subtotalCents, lang, 2)}</b>{tot.taxes.map(x => <Fragment key={x.code}><span>{x.label}</span><b>{money(x.amountCents, lang, 2)}</b></Fragment>)}<span className="g">Total</span><b className="g">{money(tot.totalCents, lang, 2)}</b></div>
        </Card>
      )}

      {tab === 'tires' && (
        <div className="grid-job">
          <Card title={unit ? `${tt('Unit', 'Unité')} ${unit.number} · ${unit.make ?? ''}` : tt('Unit', 'Unité')} actions={unit && <Link className="link" to={`/units/${unit.id}`}>{tt('Unit record', "Fiche de l'unité")}</Link>}>
            {unit ? <><WheelDiagram config={unit.config} tires={unit.tires} selected={selPos} onSelect={k => setSelPos(k)} highlight={torqueKeys} /><TreadLegend />
              {selPos && unit.tires[selPos] && <div className="pos-card"><b>{selPos}</b> · {unit.tires[selPos].size} · {unit.tires[selPos].brand} · <Tread v={unit.tires[selPos].tread32} /> · {unit.tires[selPos].psi} psi</div>}</>
              : job.type === 'yard_check' ? <p className="muted">{tt(`Yard check: ${job.readings?.length ?? 0} tread readings across the fleet.`, `Vérification en cour : ${job.readings?.length ?? 0} lectures d'usure.`)}</p> : <p className="muted">{tt('Link a unit to see its tires.', 'Liez une unité pour voir ses pneus.')}</p>}
          </Card>
          <Card title={tt('Torque records', 'Registres de couple')} actions={!frozen && <button className="btn sm" onClick={() => actions.setTorque(job.id, [...job.torque, { position: { axle: 'steer', axleNo: 1, side: 'left' }, valueFtLb: 450, pattern: 'crisscross', techName: job.techName, recordedAt: new Date().toISOString(), retorqueDueKm: s.company?.retorqueKm ?? DEFAULT_RETORQUE_KM }])}>{tt('Add', 'Ajouter')}</button>}>
            {!job.torque.length ? <p className="muted">{tt('No torque recorded.', 'Aucun couple consigné.')}</p> : (
              <table className="t"><thead><tr><th>{tt('Position', 'Position')}</th><th className="num">ft-lb</th><th>{tt('Technician', 'Technicien')}</th><th>{tt('Re-torque', 'Resserrage')}</th></tr></thead>
                <tbody>{job.torque.map((r, i) => { const c = checkTorque(r.valueFtLb, unit?.mount); const w = c.status === 'low' || c.status === 'high' ? c.status : c.status === 'unknown-system' && (r.valueFtLb < 300 || r.valueFtLb > 900) ? (r.valueFtLb < 300 ? 'low' : 'high') : null; return (
                  <tr key={i}><td>{positionLabel(r.position, lang)}</td>
                    <td className="num"><input disabled={frozen} type="number" value={r.valueFtLb} onChange={e => setTq(i, { valueFtLb: +e.target.value })} style={{ width: 84 }} />{w && <div className="flag">{w === 'low' ? tt('Below spec', 'Sous la spécification') : tt('Above spec', 'Au-dessus de la spécification')}{c.spec ? ` ${c.spec.minFtLb}-${c.spec.maxFtLb}` : ''}</div>}{r.confirmedByTech && <div className="muted small">{tt('confirmed by tech', 'confirmé par le tech')}</div>}</td>
                    <td>{r.techName}<div className="muted small">{time(r.recordedAt)}</div></td>
                    <td>{r.retorqueConfirmedAt ? <Pill k="credited">{tt('Confirmed', 'Confirmé')}</Pill> : <button className="btn sm" onClick={() => setTq(i, { retorqueConfirmedAt: new Date().toISOString() })}>{tt(`Confirm at ${r.retorqueDueKm} km`, `Confirmer à ${r.retorqueDueKm} km`)}</button>}</td>
                  </tr>); })}</tbody></table>
            )}
            {job.readings && job.readings.length > 0 && <p className="muted small">{tt(`${job.readings.length} tread readings recorded on this yard check.`, `${job.readings.length} lectures d'usure sur cette vérification.`)}</p>}
          </Card>
        </div>
      )}

      {tab === 'photos' && (
        <div className="grid-2">
          <Card title={tt('Photos', 'Photos')}>{job.photos.length ? <div className="thumbs">{job.photos.map((p, i) => <img key={i} src={p} alt="" />)}</div> : <p className="muted">{tt('No photos yet. Technicians add them from the tech app.', "Aucune photo. Les techniciens les ajoutent dans l'appli.")}</p>}</Card>
          <Card title={tt('Driver sign-off', 'Signature du chauffeur')}>{job.signature ? <div><div className="sig">{job.signature.dataUrl ? <img src={job.signature.dataUrl} alt="signature" /> : <span className="sig-name">{job.signature.name}</span>}</div><p className="muted small">{job.signature.name} · {date(job.signature.at)} {time(job.signature.at)}</p></div> : <p className="muted">{tt('Not signed yet.', 'Pas encore signé.')}</p>}</Card>
        </div>
      )}

      {tab === 'history' && (
        <Card title={tt('History', 'Historique')}><ul className="timeline">{[...job.history].reverse().map((h, i) => <li key={i}><span className="tl-dot" /><div><b>{h.who}</b> · {h.what}<div className="muted small">{date(h.at, { dateStyle: 'medium' })} {time(h.at)} · {ago(h.at)}</div></div></li>)}</ul></Card>
      )}
    </>
  );
}
