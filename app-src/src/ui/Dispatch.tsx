import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, PackageCheck, Navigation, GripVertical } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { isToday, startOfDay } from '../data/selectors';
import { km } from '../domain/fleet';
import type { Job } from '../domain/types';
import { Card, PageHeader, Pill, Avatar, Empty } from './kit';
import { MapView } from './MapView';

const H0 = 6, H1 = 20; // timeline hours

export function Dispatch() {
  const { tt, time } = useT(); const nav = useNavigate();
  const s = useStore(x => x);
  const [sel, setSel] = useState<string | undefined>();
  const fleet = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '—';
  const queue = s.jobs.filter(j => j.status === 'new').sort((a, b) => (a.priority === 'urgent' ? -1 : 0) - (b.priority === 'urgent' ? -1 : 0) || a.createdAt.localeCompare(b.createdAt));
  const todays = s.jobs.filter(j => j.techName && (isToday(j.scheduledAt)) && !['sent', 'closed'].includes(j.status));
  const job = s.jobs.find(j => j.id === sel);
  const unitSize = (j: Job) => { const u = s.units.find(x => x.id === j.unitId); return u ? Object.values(u.tires)[0]?.size : undefined; };

  const suggestions = useMemo(() => {
    if (!job) return [];
    const size = unitSize(job);
    return s.techs.filter(t => t.status !== 'off').map(t => {
      const dist = job.lat ? km(t.lat, t.lng, job.lat, job.lng!) : 0;
      const onTruck = size ? s.stock.filter(x => x.location === t.truck && s.prices.find(p => p.id === x.priceItemId)?.size === size).reduce((a, x) => a + x.qty, 0) : 0;
      const load = todays.filter(j => j.techName === t.name).length;
      const skill = job.type === 'road_call' ? t.skills.includes('road_call') : true;
      const score = dist + load * 8 - (onTruck > 0 ? 15 : 0) + (skill ? 0 : 100);
      return { t, dist, onTruck, load, size, score, eta: Math.round(dist / 70 * 60 + 5) };
    }).sort((a, b) => a.score - b.score);
  }, [job, s]); // eslint-disable-line react-hooks/exhaustive-deps

  const assign = (j: Job, techName: string, at?: Date) => {
    const when = at ?? new Date(Math.max(Date.now(), startOfDay() + H0 * 36e5));
    actions.assign(j.id, techName, when.toISOString());
    actions.updateJob(j.id, { durationMin: j.durationMin ?? (j.type === 'yard_check' ? 180 : 90) });
  };
  const pct = (iso?: string) => { if (!iso) return 0; const d = new Date(iso); return Math.max(0, Math.min(100, ((d.getHours() + d.getMinutes() / 60) - H0) / (H1 - H0) * 100)); };
  const nowPct = pct(new Date().toISOString());

  return (
    <>
      <PageHeader title={tt('Dispatch', 'Répartition')} sub={tt(`${queue.length} waiting · ${todays.length} scheduled today · drag a job onto a technician's row`, `${queue.length} en attente · ${todays.length} planifiés aujourd'hui · glissez un travail sur la ligne d'un technicien`)} />
      <div className="dispatch">
        <Card title={tt('Waiting to assign', 'En attente')} actions={<span className="pill amber">{queue.length}</span>} pad={false} className="dq">
          <div className="q-list">
            {queue.map(j => (
              <div key={j.id} className={`q-item ${sel === j.id ? 'on' : ''} ${j.priority}`} draggable onDragStart={e => e.dataTransfer.setData('text/plain', j.id)} onClick={() => setSel(j.id)}>
                <GripVertical size={14} className="muted grip" />
                <div className="grow">
                  <div className="row tight"><b>#{j.number}</b>{j.priority === 'urgent' && <Pill k="urgent" />}<Pill k={j.type} /></div>
                  <div>{fleet(j.fleetId)}{j.unit ? ` · ${tt('Unit', 'Unité')} ${j.unit}` : ''}</div>
                  <div className="muted small"><MapPin size={12} /> {j.location} · {j.description}</div>
                </div>
              </div>
            ))}
            {!queue.length && <Empty title={tt('Queue is clear', 'File vide')}>{tt('New requests from the inbox land here.', 'Les nouvelles demandes de la boîte de réception arrivent ici.')}</Empty>}
          </div>
          {job && job.status === 'new' && (
            <div className="suggest">
              <div className="muted small" style={{ fontWeight: 700 }}>{tt('Best technicians for', 'Meilleurs techniciens pour')} #{job.number}</div>
              {suggestions.map(x => (
                <div key={x.t.id} className="sug-row">
                  <Avatar name={x.t.name} color={x.t.color} size={26} />
                  <div className="grow"><b>{x.t.name}</b> · {x.t.truck}
                    <div className="muted small"><Navigation size={11} /> {x.dist.toFixed(0)} km · ~{x.eta} min · {x.load} {tt('jobs today', "travaux aujourd'hui")}{x.size && <> · <PackageCheck size={11} /> {x.onTruck} × {x.size}</>}</div>
                  </div>
                  <button className="btn sm primary" onClick={() => { assign(job, x.t.name); setSel(undefined); }}>{tt('Assign', 'Assigner')}</button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="col">
          <Card title={tt('Today', "Aujourd'hui")} pad={false}>
            <div className="tl">
              <div className="tl-head"><div className="tl-name" />{Array.from({ length: H1 - H0 + 1 }, (_, i) => <span key={i} style={{ left: `${(i / (H1 - H0)) * 100}%` }}>{String(H0 + i).padStart(2, '0')}</span>)}</div>
              {s.techs.map(t => (
                <div key={t.id} className="tl-row" onDragOver={e => e.preventDefault()} onDrop={e => {
                  const jid = e.dataTransfer.getData('text/plain'); const j = s.jobs.find(x => x.id === jid); if (!j) return;
                  const r = (e.currentTarget.querySelector('.tl-track') as HTMLElement).getBoundingClientRect();
                  const h = H0 + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (H1 - H0);
                  const d = new Date(startOfDay()); d.setMinutes(Math.round(h * 4) * 15); assign(j, t.name, d);
                }}>
                  <div className="tl-name"><Avatar name={t.name} color={t.color} size={26} /><div><b>{t.name}</b><div className="muted small">{t.truck} · <Pill k={t.status} /></div></div></div>
                  <div className="tl-track">
                    <i className="tl-now" style={{ left: `${nowPct}%` }} />
                    {todays.filter(j => j.techName === t.name).map(j => {
                      const l = pct(j.scheduledAt); const w = ((j.durationMin ?? 90) / 60) / (H1 - H0) * 100;
                      return <button key={j.id} className={`tl-job ${j.type} ${j.status}`} style={{ left: `${l}%`, width: `${Math.max(w, 4)}%`, borderColor: t.color }} title={`#${j.number} ${fleet(j.fleetId)} ${j.description ?? ''}`} onClick={() => nav(`/jobs/${j.id}`)}>
                        <b>{time(j.scheduledAt)}</b> #{j.number} · {fleet(j.fleetId)}
                      </button>;
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card title={tt('Map', 'Carte')} pad={false}>
            <MapView techs={s.techs} jobs={[...queue, ...todays]} selectedJob={sel} onJob={setSel} height={340}
              lines={job ? suggestions.slice(0, 1).filter(() => job.lat).map(x => ({ from: [x.t.lat, x.t.lng] as [number, number], to: [job.lat!, job.lng!] as [number, number], color: x.t.color })) : []} />
          </Card>
        </div>
      </div>
    </>
  );
}
