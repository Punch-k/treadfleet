// Technician: record a tire change at a wheel position (what came off and why, what went on, by DOT code).
import { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { REMOVAL_REASONS, parseDot, tireAgeYears, type RemovalReason } from '../domain/tires';
import type { Job } from '../domain/types';
import type { Unit } from '../domain/fleet';

const COMMON: RemovalReason[] = ['worn_out', 'irregular_wear', 'puncture_repairable', 'road_hazard', 'sidewall_damage', 'run_flat'];
const TREAD = [2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26];

export function TireChangePanel({ job, unit, pos }: { job: Job; unit: Unit; pos?: string }) {
  const { tt, lang } = useT(); const all = useStore(s => s.tires);
  const [openChange, setOpenChange] = useState(false);
  const [more, setMore] = useState(false);
  const [reason, setReason] = useState<RemovalReason>();
  const [offTread, setOffTread] = useState<number>();
  const [onId, setOnId] = useState<string>();
  const [newDot, setNewDot] = useState(''); const [newCost, setNewCost] = useState('');
  const [err, setErr] = useState('');
  const current = pos ? all.find(t => t.status === 'mounted' && t.unitId === unit.id && t.posKey === pos) : undefined;
  const size = current?.size ?? (pos ? unit.tires[pos]?.size : undefined);
  const stock = all.filter(t => t.status === 'in_stock' && (!size || t.size === size));
  const dot = parseDot(newDot);
  const done = job.tireChanges ?? [];
  const reset = () => { setOpenChange(false); setReason(undefined); setOffTread(undefined); setOnId(undefined); setNewDot(''); setNewCost(''); setErr(''); };

  function save() {
    setErr('');
    try {
      let on = onId;
      if (!on && newDot.trim()) {
        if (!dot.valid) throw new Error(tt('The DOT code is not complete. Check the last 4 digits (week and year).', 'Code DOT incomplet. Vérifiez les 4 derniers chiffres (semaine et année).'));
        const cost = Math.round(Number(newCost) * 100);
        if (!(cost > 0)) throw new Error(tt('Enter the tire cost so cost per km works.', 'Entrez le coût du pneu.'));
        on = actions.receiveTires([{ dot: dot.normalised, brand: current?.brand ?? 'Unknown', size: size ?? '11R22.5', kind: 'new', retreads: 0, costCents: cost }])[0];
      }
      if (!current && !on) throw new Error(tt('Pick the tire you put on.', 'Choisissez le pneu installé.'));
      if (current && !reason) throw new Error(tt('Pick why the tire came off.', 'Choisissez pourquoi le pneu a été retiré.'));
      if (!pos) return;
      actions.recordTireChange(job.id, { posKey: pos, offTireId: current?.id, reason, offTread32: offTread, onTireId: on, onTread32: on ? all.find(t => t.id === on)?.tread32 : undefined });
      reset();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }

  return (
    <>
      {pos && !openChange && <button className="btn" onClick={() => setOpenChange(true)}>{tt(`Change the tire at ${pos}`, `Changer le pneu en ${pos}`)}</button>}
      {pos && openChange && <div className="tc">
        <div className="tc-h"><b>{pos}</b>{current && <span className="muted small"> · {current.brand} {current.size} · <span className="mono">{current.dot}</span>{(() => { const a = tireAgeYears(current.dot); return a != null ? ` · ${a.toFixed(1)} ${tt('y old', 'ans')}` : ''; })()}</span>}</div>
        {current && <>
          <div className="tc-l">{tt('Why did it come off?', 'Pourquoi retiré?')}</div>
          <div className="chips big">{(Object.keys(REMOVAL_REASONS) as RemovalReason[]).filter(r => more || COMMON.includes(r) || r === reason).map(r => <button key={r} className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{REMOVAL_REASONS[r][lang === 'fr' ? 'fr' : 'en']}</button>)}{!more && <button className="chip" onClick={() => setMore(true)}>{tt('More…', 'Plus…')}</button>}</div>
          <div className="tc-l">{tt('Tread on the tire taken off (32nds)', 'Usure du pneu retiré (32e)')}</div>
          <div className="tread-keys">{TREAD.map(v => <button key={v} className={offTread === v ? 'on' : ''} onClick={() => setOffTread(v)}>{v}</button>)}</div>
        </>}
        <div className="tc-l">{tt('What went on?', 'Quel pneu installé?')}</div>
        {stock.length > 0 && <div className="chips big">{stock.slice(0, 12).map(t => <button key={t.id} className={`chip ${onId === t.id ? 'on' : ''}`} onClick={() => { setOnId(onId === t.id ? undefined : t.id); setNewDot(''); }}>{t.brand} · <span className="mono">{t.dot.replace('DOT ', '')}</span></button>)}</div>}
        <label className="tc-l">{tt('Or type / scan a new DOT code', 'Ou tapez / balayez un nouveau DOT')}
          <input value={newDot} onChange={e => { setNewDot(e.target.value.toUpperCase()); setOnId(undefined); }} placeholder="DOT B6 1X ABC 4125" autoCapitalize="characters" /></label>
        {newDot && <div className={`small ${dot.valid ? 'muted' : 'flag'}`}>{dot.valid ? tt(`Made week ${dot.week} of ${dot.year}`, `Fabriqué semaine ${dot.week} de ${dot.year}`) : tt('Not a complete DOT code yet', 'Code DOT incomplet')}</div>}
        {newDot && dot.valid && <label className="tc-l">{tt('Tire cost ($)', 'Coût du pneu ($)')}<input inputMode="decimal" value={newCost} onChange={e => setNewCost(e.target.value)} /></label>}
        {err && <div className="banner bad">{err}</div>}
        <div className="row"><button className="btn primary xl" onClick={save}><Check size={18} />{tt('Save tire change', 'Enregistrer')}</button>
          <button className="btn ghost" onClick={reset}><RotateCcw size={15} />{tt('Cancel', 'Annuler')}</button></div>
      </div>}
      {done.length > 0 && <ul className="tc-done">{done.map((d, i) => <li key={i}><b>{d.posKey}</b>{d.offDot && <> · {tt('off', 'retiré')} <span className="mono">{d.offDot}</span> ({d.reason && REMOVAL_REASONS[d.reason][lang === 'fr' ? 'fr' : 'en']})</>}{d.onDot && <> · {tt('on', 'installé')} <span className="mono">{d.onDot}</span></>}</li>)}</ul>}
    </>
  );
}
