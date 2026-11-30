// Technician app extras: labour timers, barcode part scanning, unit history and documents.
import { useEffect, useRef, useState } from 'react';
import { Timer, Square, Play, ScanLine, X, History, FileText, ShieldCheck, Keyboard } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { TORQUE_SPECS } from '../domain/specs';
import type { Job } from '../domain/types';
import { Pill } from './kit';

const TASKS = ['Travel', 'Set-up and safety', 'Tire work', 'Torque and checks', 'Paperwork'];
const mins = (a: string, b?: string) => Math.max(0, Math.round(((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 60000));
const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

export function TimerBar({ job }: { job: Job }) {
  const { tt } = useT(); const s = useStore(x => x);
  const tech = job.techName ?? ''; const entries = s.time.filter(t => t.jobId === job.id);
  const running = s.time.find(t => t.techName === tech && !t.end);
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick(x => x + 1), 15000); return () => clearInterval(t); }, []);
  const total = entries.reduce((a, t) => a + mins(t.start, t.end), 0);
  const [task, setTask] = useState(TASKS[2]);
  return (
    <section className="step timer">
      <h2><Timer size={18} />{tt('Labour time', 'Temps de travail')} <span className="muted small" style={{ marginLeft: 'auto' }}>{tt('total', 'total')} {hm(total)}</span></h2>
      {running && running.jobId === job.id ? (
        <div className="timer-run"><span className="rec-dot" /><b>{running.task}</b><span className="mono">{hm(mins(running.start))}</span><button className="btn" onClick={() => actions.stopTimer(tech)}><Square size={15} />{tt('Stop', 'Arrêter')}</button></div>
      ) : (
        <div className="row"><select value={task} onChange={e => setTask(e.target.value)} style={{ flex: 1 }}>{TASKS.map(t => <option key={t}>{t}</option>)}</select><button className="btn primary" onClick={() => actions.startTimer(job.id, tech, task)}><Play size={15} />{tt('Start', 'Démarrer')}</button></div>
      )}
      {running && running.jobId !== job.id && <p className="flag">{tt('A timer is running on another job; starting here stops it.', 'Un chrono tourne sur un autre travail; démarrer ici l’arrête.')}</p>}
      {entries.length > 0 && <table className="t compact"><tbody>{entries.map(t => <tr key={t.id}><td>{t.task}</td><td className="muted small">{new Date(t.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</td><td className="num mono">{t.end ? hm(mins(t.start, t.end)) : <Pill tone="green">{tt('running', 'en cours')}</Pill>}</td></tr>)}</tbody></table>}
    </section>
  );
}

type Detector = { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };

export function PartScanner({ job }: { job: Job }) {
  const { tt } = useT(); const s = useStore(x => x);
  const [open, setOpen] = useState(false); const [typed, setTyped] = useState(''); const [msg, setMsg] = useState<string>();
  const video = useRef<HTMLVideoElement>(null);
  const W = window as unknown as { BarcodeDetector?: new (o?: { formats: string[] }) => Detector };
  const supported = !!W.BarcodeDetector;
  useEffect(() => {
    if (!open || !supported) return;
    let stream: MediaStream | undefined; let stop = false;
    const det = new W.BarcodeDetector!({ formats: ['code_128', 'code_39', 'ean_13', 'upc_a', 'qr_code', 'data_matrix'] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (video.current) { video.current.srcObject = stream; await video.current.play(); }
        while (!stop) {
          if (video.current && video.current.readyState >= 2) {
            const codes = await det.detect(video.current).catch(() => []);
            if (codes[0]) { found(codes[0].rawValue); break; }
          }
          await new Promise(r => setTimeout(r, 250));
        }
      } catch { setMsg(tt('Camera not available. Type the code instead.', 'Caméra indisponible. Tapez le code.')); }
    })();
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = (code: string) => {
    const ok = actions.scanPart(job.id, code);
    setMsg(ok ? tt(`Added ${code} to the job`, `${code} ajouté au travail`) : tt(`${code} is not in the price list; noted for the office`, `${code} absent de la liste; noté pour le bureau`));
    setOpen(false); setTyped('');
  };
  const frozen = ['approved', 'sent', 'closed'].includes(job.status);
  return (
    <section className="step">
      <h2><ScanLine size={18} />{tt('Parts', 'Pièces')}</h2>
      <p className="muted small">{tt('Scan the barcode on the tire or part. It is added to the invoice at your company price and comes off your truck stock when the invoice is sent.', 'Scannez le code-barres. Il est ajouté à la facture et retiré du stock du camion à l’envoi.')}</p>
      {open && <div className="scanner"><video ref={video} playsInline muted /><span className="scan-frame" /><button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button></div>}
      {!frozen && <div className="row">
        {supported && <button className="btn primary" onClick={() => { setMsg(undefined); setOpen(true); }}><ScanLine size={16} />{tt('Scan barcode', 'Scanner')}</button>}
        <input placeholder={supported ? tt('or type the code', 'ou tapez le code') : tt('Type the part code or tire size', 'Tapez le code ou la dimension')} value={typed} onChange={e => setTyped(e.target.value)} style={{ flex: 1, minWidth: 120 }} />
        <button className="btn" disabled={!typed.trim()} onClick={() => found(typed)}><Keyboard size={15} />{tt('Add', 'Ajouter')}</button>
      </div>}
      {!supported && <p className="muted small">{tt('This phone’s browser has no built-in barcode reader (iPhone Safari). Typing the code works the same; the installed app adds the camera scanner.', 'Ce navigateur n’a pas de lecteur intégré. Taper le code fonctionne pareil.')}</p>}
      {msg && <div className="note-ok">{msg}</div>}
      {(job.scannedParts ?? []).length > 0 && <table className="t compact"><tbody>{job.scannedParts!.map((p, i) => <tr key={i}><td className="mono">{p.code}</td><td>{s.prices.find(x => x.id === p.priceItemId)?.description ?? <span className="flag">{tt('not in price list', 'absent de la liste')}</span>}</td></tr>)}</tbody></table>}
    </section>
  );
}

export function UnitInfo({ job }: { job: Job }) {
  const { tt, date } = useT(); const st = useStatus(); const s = useStore(x => x);
  const u = s.units.find(x => x.id === job.unitId) ?? s.units.find(x => x.fleetId === job.fleetId && x.number === job.unit);
  const [open, setOpen] = useState(false);
  if (!u) return null;
  const hist = s.jobs.filter(j => j.id !== job.id && (j.unitId === u.id || (j.fleetId === u.fleetId && j.unit === u.number))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const spec = TORQUE_SPECS.find(x => x.system === u.mount);
  const warranty = u.warrantyUntil && Date.parse(u.warrantyUntil) > Date.now();
  return (
    <section className="step">
      <button className="step-toggle" onClick={() => setOpen(o => !o)}><h2><History size={18} />{tt('Unit history and documents', 'Historique et documents')}</h2><span className="muted small">{open ? tt('Hide', 'Masquer') : tt('Show', 'Afficher')}</span></button>
      {open && <>
        <div className="kv small"><span>{tt('Vehicle', 'Véhicule')}</span><b>{u.make} {u.year}</b><span>VIN</span><b className="mono">{u.vin ?? '—'}</b><span>{tt('Wheel torque', 'Couple des roues')}</span><b>{spec ? `${spec.minFtLb}-${spec.maxFtLb} ft-lb · ${spec.label}` : tt('Check wheel chart', 'Voir la fiche')}</b>
          <span>{tt('Warranty', 'Garantie')}</span><b>{warranty ? <Pill tone="green">{tt('until', 'jusqu’au')} {date(u.warrantyUntil)}</Pill> : <span className="muted">{tt('expired', 'expirée')}</span>}</b></div>
        <h3 className="row tight" style={{ marginTop: 6 }}><ShieldCheck size={15} />{tt('Recent work', 'Travaux récents')}</h3>
        {hist.length ? <table className="t compact"><tbody>{hist.map(j => <tr key={j.id}><td className="small">{date(j.createdAt)}</td><td className="small">{st(j.type)} · {j.description}</td><td className="small num">{j.torque.map(t => t.valueFtLb).join(', ')}{j.torque.length ? ' ft-lb' : ''}</td></tr>)}</tbody></table> : <p className="muted small">{tt('No earlier work.', 'Aucun travail antérieur.')}</p>}
        <h3 className="row tight"><FileText size={15} />{tt('Glove box', 'Coffre à gants')}</h3>
        <ul className="docs">{(u.docs ?? []).map(d => <li key={d.id}><FileText size={14} /><span>{d.name}</span><span className="muted small">{d.kind}</span></li>)}</ul>
        <p className="muted small">{tt('Recall notices appear here when the hosted app checks the VIN against Transport Canada recalls.', 'Les rappels apparaîtront ici une fois le NIV vérifié auprès de Transports Canada.')}</p>
      </>}
    </section>
  );
}
