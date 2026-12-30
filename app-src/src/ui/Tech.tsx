// Technician phone app. One job at a time, large tap targets, works with no signal (everything saves on the phone).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Mic, Square, Camera, Video, Navigation, Phone, Check, WifiOff, Play, PenLine, Keyboard, Sparkles, AlertTriangle, ChevronRight } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { extractJob, fileToDataUrl, useRecorder } from '../services';
import { linesFromExtraction, positionLabel } from '../domain/lines';
import { priceListFor } from '../domain/accounts';
import { TextButtons } from './Texts';
import { PushAlerts } from './PushAlerts';
import { torqueFromExtraction, DEFAULT_RETORQUE_KM } from '../domain/torque';
import { checkTorque } from '../domain/specs';
import { posKey } from '../domain/fleet';
import { SAMPLE_NOTE } from '../sample';
import { Pill, Avatar, Tread } from './kit';
import { WheelDiagram, TreadLegend } from './WheelDiagram';
import { TimerBar, PartScanner, UnitInfo } from './TechExtras';
import { TireChangePanel } from './TireChange';
import type { Job } from '../domain/types';
import { Fragment } from 'react';
import { Send, Mail, Building2 } from 'lucide-react';
import { blockers, BLOCKER_TEXT, totals, lineTotal } from '../domain/invoice';
import { money } from '../data/selectors';

export function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => { const a = () => setOn(true), b = () => setOn(false); addEventListener('online', a); addEventListener('offline', b); return () => { removeEventListener('online', a); removeEventListener('offline', b); }; }, []);
  return on;
}

function OfflineBar() {
  const { tt } = useT(); const on = useOnline();
  if (on) return null;
  return <div className="offline-bar"><WifiOff size={15} />{tt('No signal. Everything is saved on this phone and syncs when you are back online.', 'Aucun signal. Tout est enregistré sur ce téléphone et se synchronise au retour du réseau.')}</div>;
}

const ACTIVE: Job['status'][] = ['new', 'dispatched', 'recorded'];

export function TechToday() {
  const { tt, time } = useT(); const st = useStatus();
  const s = useStore(x => x);
  const me = s.techs.find(t => t.id === s.techId) ?? s.techs[0];
  const mine = s.jobs.filter(j => j.techName === me?.name);
  const open = mine.filter(j => ACTIVE.includes(j.status)).sort((a, b) => (a.priority === 'urgent' ? -1 : 0) - (b.priority === 'urgent' ? -1 : 0) || (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
  const sent = mine.filter(j => j.status === 'review' && j.completedAt && Date.now() - Date.parse(j.completedAt) < 864e5);
  const fleet = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '—';
  if (!me) return <div className="tech"><div className="card empty">{tt('Add a technician in Team first.', "Ajoutez d'abord un technicien dans Équipe.")}</div></div>;
  return (
    <div className="tech">
      <OfflineBar />
      <div className="tech-hello">
        <Avatar name={me.name} color={me.color} size={40} />
        <div><div className="muted small">{tt('Signed in as', 'Connecté en tant que')}</div>
          <select className="bare" value={me.id} onChange={e => actions.setTech(e.target.value)} aria-label={tt('Technician', 'Technicien')}>{s.techs.map(t => <option key={t.id} value={t.id}>{t.name} · {t.truck}</option>)}</select></div>
      </div>
      <h1 className="tech-h">{tt('Your jobs', 'Vos travaux')} <span className="muted">({open.length})</span></h1>
      {!open.length && <div className="card empty">{tt('Nothing assigned right now. New jobs from dispatch appear here.', 'Rien d’assigné pour le moment. Les nouveaux travaux de la répartition apparaissent ici.')}</div>}
      {open.map((j, i) => (
        <Link key={j.id} to={`/jobs/${j.id}`} className={`jobcard ${j.priority === 'urgent' ? 'urgent' : ''}`}>
          <div className="jc-top"><span>{i === 0 ? tt('NEXT', 'PROCHAIN') : time(j.scheduledAt)} · {st(j.type)} · #{j.number}</span>{j.priority === 'urgent' ? <Pill k="urgent" /> : <Pill k={j.status} />}</div>
          <b>{fleet(j.fleetId)}{j.unit ? ` · ${tt('Unit', 'Unité')} ${j.unit}` : ''}</b>
          <span className="muted">{j.location}{j.description ? ` · ${j.description}` : ''}</span>
          <ChevronRight className="jc-go" size={20} />
        </Link>
      ))}
      {sent.length > 0 && <>
        <h2 className="tech-h2">{tt('Sent to the office today', "Envoyés au bureau aujourd'hui")}</h2>
        {sent.map(j => <div key={j.id} className="jobcard done"><div className="jc-top"><span>#{j.number}</span><Pill k="review" /></div><b>{fleet(j.fleetId)} · {j.unit}</b></div>)}
      </>}
    </div>
  );
}

function Signature({ onSave }: { onSave: (dataUrl: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null); const drawing = useRef(false); const [has, setHas] = useState(false);
  const pt = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (ref.current!.width / r.width), (e.clientY - r.top) * (ref.current!.height / r.height)]; };
  return (
    <div>
      <canvas ref={ref} width={600} height={180} className="sigpad"
        onPointerDown={e => { drawing.current = true; const c = ref.current!.getContext('2d')!; const [x, y] = pt(e); c.lineWidth = 3; c.lineCap = 'round'; c.strokeStyle = '#1d2433'; c.beginPath(); c.moveTo(x, y); (e.target as Element).setPointerCapture(e.pointerId); }}
        onPointerMove={e => { if (!drawing.current) return; const c = ref.current!.getContext('2d')!; const [x, y] = pt(e); c.lineTo(x, y); c.stroke(); setHas(true); }}
        onPointerUp={() => { drawing.current = false; }} />
      <div className="row"><button className="btn sm" onClick={() => { ref.current!.getContext('2d')!.clearRect(0, 0, 600, 180); setHas(false); }}>Clear</button>
        <button className="btn sm primary" disabled={!has} onClick={() => onSave(ref.current!.toDataURL('image/png'))}><Check size={14} />Save</button></div>
    </div>
  );
}

export function TechJob() {
  const { id } = useParams(); const nav = useNavigate(); const { tt, lang } = useT(); const st = useStatus();
  const s = useStore(x => x);
  const job = s.jobs.find(j => j.id === id || String(j.number) === id);
  const r = useRecorder(lang);
  const [busy, setBusy] = useState(false); const [typing, setTyping] = useState(false);
  const [selPos, setSelPos] = useState<string>(); const [signer, setSigner] = useState('');
  if (!job) return <div className="tech"><div className="card empty">{tt('Job not found.', 'Travail introuvable.')}</div></div>;
  const fleet = s.fleets.find(f => f.id === job.fleetId);
  const unit = s.units.find(u => u.id === job.unitId) ?? s.units.find(u => u.fleetId === job.fleetId && u.number === job.unit);
  const started = !!job.startedAt; const recorded = !!job.transcript;
  const allTorqueOk = job.torque.every(t => t.confirmedByTech);
  const checklist = job.checklist ?? [
    { id: 'c1', label: tt('Wheel chocks set, hazard lights on', 'Cales de roue en place, feux de détresse'), done: false },
    { id: 'c2', label: tt('Studs and nuts inspected, threads clean', 'Goujons et écrous inspectés, filets propres'), done: false },
    { id: 'c3', label: tt('Torqued in a star pattern with a calibrated wrench', 'Serré en étoile avec une clé étalonnée'), done: false },
    { id: 'c4', label: tt('Driver told to return for re-torque at 80-160 km', 'Chauffeur avisé du resserrage à 80-160 km'), done: false },
  ];
  const canComplete = recorded && allTorqueOk && checklist.every(c => c.done);

  const submit = async () => {
    setBusy(true);
    const { transcript, extracted } = await extractJob({ transcript: r.transcript, audio: r.audio, lang, prices: s.prices });
    actions.updateJob(job.id, {
      transcript, extracted, unit: job.unit || extracted.unit,
      lines: linesFromExtraction(extracted, priceListFor(s.prices, s.fleets.find(f => f.id === job.fleetId)), lang),
      torque: torqueFromExtraction(extracted, job.techName, new Date().toISOString(), s.company?.retorqueKm ?? DEFAULT_RETORQUE_KM),
      status: 'recorded',
    }, 'voice note recorded');
    setBusy(false);
  };
  const recordTread = (k: string, v: number) => {
    if (!unit) return;
    const now = new Date().toISOString();
    actions.upsertUnit({ ...unit, tires: { ...unit.tires, [k]: { ...(unit.tires[k] ?? { size: '', installedAt: now }), tread32: v } }, readings: [...unit.readings, { at: now, posKey: k, tread32: v, jobId: job.id }] });
  };

  return (
    <div className="tech">
      <OfflineBar />
      <button className="btn ghost sm" onClick={() => nav('/')}><ArrowLeft size={16} />{tt('My jobs', 'Mes travaux')}</button>
      <div className="card tj-head">
        <div className="muted small">{st(job.type)} · #{job.number} {job.priority === 'urgent' && <Pill k="urgent" />}</div>
        <h1>{fleet?.name ?? '—'}{job.unit ? ` · ${tt('Unit', 'Unité')} ${job.unit}` : ''}</h1>
        <div className="muted">{job.location}{job.description ? ` · ${job.description}` : ''}</div>
        {job.po && <div className="small">PO <b className="mono">{job.po}</b></div>}
        <div className="row" style={{ marginTop: 10 }}>
          {job.location && <a className="btn" href={`https://maps.google.com/?q=${encodeURIComponent(job.location)}`} target="_blank" rel="noreferrer"><Navigation size={16} />{tt('Navigate', 'Itinéraire')}</a>}
          {fleet?.phone && <a className="btn" href={`tel:${fleet.phone}`}><Phone size={16} />{tt('Call fleet', 'Appeler la flotte')}</a>}
        </div>
      </div>

      <UnitInfo job={job} />

      {/* Step 1: start */}
      <section className={`step ${started ? 'ok' : 'now'}`}>
        <h2><span className="sn">1</span>{tt('Arrive and start', 'Arriver et commencer')}</h2>
        {!started && <TextButtons jobId={job.id} to="fleet" kinds={['on_the_way']} />}
        {started ? <p className="muted">{tt('Started', 'Commencé')} {new Date(job.startedAt!).toLocaleTimeString()}</p>
          : <button className="btn primary xl" onClick={() => { actions.updateJob(job.id, { startedAt: new Date().toISOString(), status: job.status === 'new' ? 'dispatched' : job.status }, 'arrived and started'); if (job.techName) actions.startTimer(job.id, job.techName, 'Set-up and safety'); }}><Play size={18} />{tt('Start job', 'Commencer le travail')}</button>}
      </section>

      {started && <TimerBar job={job} />}

      {/* Step 2: voice note */}
      <section className={`step ${recorded ? 'ok' : started ? 'now' : ''}`}>
        <h2><span className="sn">2</span>{tt('Say what you did', 'Dites ce que vous avez fait')}</h2>
        {!recorded ? <>
          <p className="muted small">{tt('Unit, position, tire size, tread removed, torque, casing, hours. Speak naturally; English or French.', 'Unité, position, dimension, usure retirée, couple, carcasse, heures. Parlez normalement, en français ou en anglais.')}</p>
          {r.recovered && !r.transcript && <div className="note-ok">{tt('An unfinished recording was recovered from this phone.', 'Un enregistrement inachevé a été récupéré sur ce téléphone.')}</div>}
          <button className={`talk ${r.recording ? 'on' : ''}`} onClick={() => (r.recording ? r.stop() : r.start())}>
            {r.recording ? <Square size={26} /> : <Mic size={30} />}<span>{r.recording ? `${tt('Stop', 'Arrêter')} · ${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}` : tt('Tap to record', 'Touchez pour enregistrer')}</span>
          </button>
          {!r.liveSupported && <p className="muted small center">{tt('This browser cannot show words live. Type the note, or use a sample.', 'Ce navigateur n’affiche pas les mots en direct. Tapez la note ou utilisez un exemple.')}</p>}
          {(r.transcript || r.recording) && !typing && <div className="transcript">{r.transcript || tt('Listening…', 'À l’écoute…')}</div>}
          {typing && <textarea rows={5} value={r.transcript} onChange={e => r.setTranscript(e.target.value)} autoFocus />}
          <div className="row center">
            <button className="btn ghost sm" onClick={() => setTyping(x => !x)}><Keyboard size={15} />{tt('Type instead', 'Taper plutôt')}</button>
            <button className="btn ghost sm" onClick={() => r.setTranscript(SAMPLE_NOTE[lang])}><Sparkles size={15} />{tt('Use a sample note', 'Utiliser un exemple')}</button>
          </div>
          <button className="btn primary xl" disabled={busy || !r.transcript.trim() || r.recording} onClick={submit}>{busy ? tt('Reading your note…', 'Lecture de la note…') : tt('Read my note', 'Lire ma note')}</button>
        </> : <>
          <div className="transcript">{job.transcript}</div>
          {job.extracted && <table className="t compact"><tbody>
            {job.extracted.wheels.map((w, i) => <tr key={i}><td>{positionLabel(w.position, lang)}</td><td>{w.removedTread32 != null && <Tread v={w.removedTread32} />}</td><td>{w.installedSize}</td><td className="num">{w.torqueFtLb ? `${w.torqueFtLb} ft-lb` : ''}</td></tr>)}
            {job.extracted.uncertain.length > 0 && <tr><td colSpan={4} className="flag">{tt('Not heard clearly: ', 'Pas bien entendu : ')}{job.extracted.uncertain.join(', ')}{tt(' (the office will check)', ' (le bureau vérifiera)')}</td></tr>}
          </tbody></table>}
          <p className="muted small">{tt(`${job.lines.length} invoice lines priced from your company's list.`, `${job.lines.length} lignes de facture tarifées selon la liste de l'entreprise.`)}</p>
          <button className="btn ghost sm" onClick={() => actions.updateJob(job.id, { transcript: undefined, extracted: undefined, lines: [], torque: [], status: 'dispatched' }, 'voice note cleared')}>{tt('Record again', 'Réenregistrer')}</button>
        </>}
      </section>

      {/* Step 3: torque confirmation (safety) */}
      {recorded && <section className={`step ${allTorqueOk ? 'ok' : 'now'}`}>
        <h2><span className="sn">3</span>{tt('Confirm torque', 'Confirmer le couple')}</h2>
        {!job.torque.length && <p className="muted">{tt('No torque was heard in your note. Record again and say the value, or the office will add it.', "Aucun couple entendu. Réenregistrez en disant la valeur, ou le bureau l'ajoutera.")}</p>}
        {job.torque.map((t, i) => {
          const c = checkTorque(t.valueFtLb, unit?.mount);
          return (
            <div key={i} className={`tq ${c.status === 'ok' ? '' : 'bad'}`}>
              <div><div className="muted small">{positionLabel(t.position, lang)}</div><b className="tq-v">{t.valueFtLb} ft-lb</b>
                <div className={`small ${c.status === 'ok' ? 'muted' : 'flag'}`}>{c.status !== 'ok' && <AlertTriangle size={13} />} {c.message}</div></div>
              {t.confirmedByTech ? <Pill k="approved">{tt('Confirmed', 'Confirmé')}</Pill>
                : <button className="btn primary" onClick={() => actions.setTorque(job.id, job.torque.map((x, k) => (k === i ? { ...x, confirmedByTech: new Date().toISOString() } : x)))}><Check size={16} />{tt('Confirm', 'Confirmer')}</button>}
            </div>
          );
        })}
      </section>}

      {/* Step 4: tread readings */}
      {unit && started && <section className="step">
        <h2><span className="sn">4</span>{tt('Tires: tread and changes', 'Pneus : usure et changements')}</h2>
        <p className="muted small">{tt('Tap a tire: enter its tread, or record a tire change by DOT code. The fleet sees both in its portal.', 'Touchez un pneu : entrez son usure ou notez un changement par code DOT. La flotte voit les deux.')}</p>
        <WheelDiagram config={unit.config} tires={unit.tires} selected={selPos} onSelect={k => setSelPos(k)} highlight={[...job.torque.map(t => posKey(t.position)), ...(job.tireChanges ?? []).map(c => c.posKey)]} />
        <TreadLegend />
        {selPos && <div className="tread-pad"><b>{selPos}</b><div className="tread-keys">{[2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20, 24].map(v => <button key={v} className={unit.tires[selPos]?.tread32 === v ? 'on' : ''} onClick={() => recordTread(selPos, v)}>{v}</button>)}</div><span className="muted small">/32</span></div>}
        <TireChangePanel key={selPos} job={job} unit={unit} pos={selPos} />
      </section>}

      {/* Step 5: photos */}
      {started && <section className={`step ${job.photos.length ? 'ok' : ''}`}>
        <h2><span className="sn">5</span>{tt('Photos and video', 'Photos et vidéo')}</h2>
        <p className="muted small">{tt('Before and after, damage, DOT code, receipts. They go on the invoice the fleet receives.', 'Avant et après, dommages, code DOT, reçus. Joints à la facture.')}</p>
        <div className="thumbs">
          {job.photos.map((p, i) => p.startsWith('video:') ? <span key={i} className="thumb-video"><Video size={20} /><span>{p.slice(6)}</span></span> : <img key={i} src={p} alt="" />)}
          <label className="thumb-add"><Camera size={22} />{tt('Photo', 'Photo')}
            <input type="file" accept="image/*" capture="environment" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) actions.updateJob(job.id, { photos: [...job.photos, await fileToDataUrl(f)] }, 'photo added'); e.target.value = ''; }} /></label>
          <label className="thumb-add"><Video size={22} />{tt('Video', 'Vidéo')}
            <input type="file" accept="video/*" capture="environment" hidden onChange={e => { const f = e.target.files?.[0]; if (f) actions.updateJob(job.id, { photos: [...job.photos, `video:${f.name} · ${(f.size / 1e6).toFixed(1)} MB`] }, 'video added'); e.target.value = ''; }} /></label>
        </div>
      </section>}

      {started && <PartScanner job={job} />}

      {/* Step 6: checklist + sign-off */}
      {recorded && <section className={`step ${checklist.every(c => c.done) ? 'ok' : 'now'}`}>
        <h2><span className="sn">6</span>{tt('Safety checklist', 'Liste de sécurité')}</h2>
        {checklist.map(c => <label key={c.id} className="check"><input type="checkbox" checked={c.done} onChange={e => actions.updateJob(job.id, { checklist: checklist.map(x => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} />{c.label}</label>)}
        <h3 className="row tight" style={{ marginTop: 14 }}><PenLine size={16} />{tt('Driver signature', 'Signature du chauffeur')}</h3>
        {job.signature ? <div className="sig"><img src={job.signature.dataUrl} alt="signature" /><span className="muted small">{job.signature.name}</span></div> : <>
          <input placeholder={tt('Driver name', 'Nom du chauffeur')} value={signer} onChange={e => setSigner(e.target.value)} />
          <Signature onSave={d => actions.updateJob(job.id, { signature: { name: signer || tt('Driver', 'Chauffeur'), dataUrl: d, at: new Date().toISOString() } }, 'driver signed')} />
        </>}
      </section>}

      {/* Step 7: invoice. The technician sends it from the truck: the fleet gets it by email and in its portal, the office gets it in Invoices. */}
      {recorded && <InvoiceStep jobId={job.id} canComplete={canComplete} />}
    </div>
  );
}

function InvoiceStep({ jobId, canComplete }: { jobId: string; canComplete: boolean }) {
  const { tt, lang } = useT(); const nav = useNavigate();
  const s = useStore(x => x); const job = s.jobs.find(j => j.id === jobId)!;
  const fleet = s.fleets.find(f => f.id === job.fleetId);
  const direct = s.company?.techSendsInvoice !== false;
  const tot = totals(job); const b = blockers(job, fleet);
  const ready = canComplete && !b.length;
  const send = () => {
    const now = new Date().toISOString();
    const no = s.company ? `${s.company.invoicePrefix}${s.company.nextInvoiceNo}` : '';
    actions.updateJob(job.id, { status: 'review', completedAt: job.completedAt ?? now }, 'job completed on site');
    if (!direct) { nav('/'); return; }
    actions.approve(job.id); actions.markSent(job.id);
    actions.updateJob(job.id, {}, `invoice ${no} sent from the truck by ${job.techName} to ${fleet?.apEmail ?? fleet?.name} and the office`);
  };
  if (job.sentAt) return (
    <section className="step ok">
      <h2><span className="sn">7</span>{tt('Invoice sent', 'Facture envoyée')} · {job.invoiceNo}</h2>
      <div className="sent-to"><Mail size={18} /><span>{tt('Customer', 'Client')}: <b>{fleet?.name}</b><span className="muted small block">{fleet?.apEmail} · {tt('and in their fleet portal', 'et dans leur portail flotte')}</span></span></div>
      <div className="sent-to"><Building2 size={18} /><span>{tt('Office', 'Bureau')}: <b>{s.company?.name}</b><span className="muted small block">{tt('recorded in Invoices, ready for payment and QuickBooks', 'inscrite dans Factures, prête pour le paiement et QuickBooks')}</span></span></div>
      <button className="btn xl" onClick={() => nav('/')}>{tt('Back to my jobs', 'Retour à mes travaux')}</button>
    </section>
  );
  if (job.status === 'review' && !direct) return <section className="step ok"><h2><span className="sn">7</span>{tt('Sent to the office for invoicing', 'Envoyé au bureau pour facturation')}</h2></section>;
  return (
    <section className={`step ${ready ? 'now' : ''}`}>
      <h2><span className="sn">7</span>{direct ? tt('Review and send invoice', 'Vérifier et envoyer la facture') : tt('Complete job', 'Terminer le travail')}</h2>
      <div className="grid2">
        <label className="f">{tt('Unit', 'Unité')}<input value={job.unit ?? ''} onChange={e => actions.updateJob(job.id, { unit: e.target.value })} /></label>
        <label className="f">PO{fleet?.poRequired ? ' *' : ''}<input value={job.po ?? ''} placeholder={fleet?.notes} onChange={e => actions.updateJob(job.id, { po: e.target.value })} /></label>
      </div>
      <table className="t compact"><tbody>{job.lines.map(l => <tr key={l.id}><td>{l.description}{l.needsReview && <div className="flag">{tt('Check this line', 'Vérifiez cette ligne')} · <button className="link-btn" onClick={() => actions.setLines(job.id, job.lines.map(x => (x.id === l.id ? { ...x, needsReview: false } : x)))}>OK</button></div>}</td><td className="num">{l.qty}</td><td className="num">{money(lineTotal(l.qty, l.unitPriceCents), lang, 2)}</td></tr>)}</tbody></table>
      <div className="totals"><span>{tt('Subtotal', 'Sous-total')}</span><b>{money(tot.subtotalCents, lang, 2)}</b>{tot.taxes.map(x => <Fragment key={x.code}><span>{x.label}</span><b>{money(x.amountCents, lang, 2)}</b></Fragment>)}<span className="g">Total</span><b className="g">{money(tot.totalCents, lang, 2)}</b></div>
      {(b.length > 0 || !canComplete) && <ul className="blockers small">{!canComplete && <li>{tt('Confirm every torque value and tick the safety checklist', 'Confirmez chaque couple et cochez la liste')}</li>}{b.map(x => <li key={x}>{BLOCKER_TEXT[x][lang]}</li>)}</ul>}
      {direct && <p className="muted small">{tt(`Goes to ${fleet?.apEmail ?? fleet?.name ?? 'the customer'} and their portal, and into the office's Invoices at the same time. Prices come only from the company list.`, `Envoyée à ${fleet?.apEmail ?? fleet?.name ?? 'le client'} et à son portail, et inscrite au bureau en même temps.`)}</p>}
      <button className="btn primary xl" disabled={!ready} onClick={send}><Send size={18} />{direct ? tt(`Send invoice · ${money(tot.totalCents, lang, 2)}`, `Envoyer la facture · ${money(tot.totalCents, lang, 2)}`) : tt('Complete and send to office', 'Terminer et envoyer au bureau')}</button>
    </section>
  );
}

export function TechHistory() {
  const { tt, lang, date, time } = useT(); const st = useStatus();
  const s = useStore(x => x); const me = s.techs.find(t => t.id === s.techId) ?? s.techs[0];
  const done = s.jobs.filter(j => j.techName === me?.name && j.completedAt).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')).slice(0, 30);
  return (
    <div className="tech">
      <h1 className="tech-h">{tt('Done', 'Terminés')}</h1>
      {done.map(j => <Link key={j.id} to={`/jobs/${j.id}`} className="jobcard done"><div className="jc-top"><span>{date(j.completedAt)} {time(j.completedAt)} · {st(j.type)}</span>{j.invoiceNo ? <Pill k="sent">{j.invoiceNo}</Pill> : <Pill k={j.status} />}</div><b>{s.fleets.find(f => f.id === j.fleetId)?.name} · {j.unit}</b><span className="muted small">{j.lines.length ? money(totals(j).totalCents, lang, 2) : ''}</span></Link>)}
      {!done.length && <div className="card empty">{tt('No finished jobs yet.', 'Aucun travail terminé.')}</div>}
    </div>
  );
}

export function TechMe() {
  const { tt, lang } = useT(); const s = useStore(x => x); const me = s.techs.find(t => t.id === s.techId) ?? s.techs[0];
  if (!me) return null;
  const today = s.jobs.filter(j => j.techName === me.name && j.completedAt && new Date(j.completedAt).toDateString() === new Date().toDateString());
  return (
    <div className="tech">
      <div className="tech-hello"><Avatar name={me.name} color={me.color} size={48} /><div><b style={{ fontSize: 17 }}>{me.name}</b><div className="muted small">{me.truck} · {me.phone}</div></div></div>
      <div className="card"><div className="kv"><span>{tt('Jobs today', "Travaux aujourd'hui")}</span><b>{today.length}</b><span>{tt('Invoiced today', "Facturé aujourd'hui")}</span><b>{money(today.reduce((a, j) => a + totals(j).subtotalCents, 0), lang)}</b><span>{tt('Shift', 'Quart')}</span><b>{me.shiftStart}-{me.shiftEnd}</b></div></div>
      <div className="card stack">
        <label className="f">{tt('Signed in as', 'Connecté en tant que')}<select value={me.id} onChange={e => actions.setTech(e.target.value)}>{s.techs.map(t => <option key={t.id} value={t.id}>{t.name} · {t.truck}</option>)}</select></label>
        <label className="f">{tt('Language', 'Langue')}<select value={lang} onChange={e => actions.setLang(e.target.value as 'en' | 'fr')}><option value="en">English</option><option value="fr">Français</option></select></label>
      </div>
      <PushAlerts />
      <p className="muted small center">{tt('Parts used come off your truck stock automatically when an invoice is sent.', 'Les pièces utilisées sortent du stock du camion à l’envoi de la facture.')}</p>
    </div>
  );
}
