// Live map: every truck and trailer of every fleet customer, the technicians and open jobs, geofenced yards and alerts.
// Positions come from telematics (Geotab / Samsara / Motive) in the hosted app; the demo plays positions back at 15x speed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Search, Truck, Wrench, MapPin, Layers, Radio, Siren, X, Navigation, Gauge, User, CircleAlert, Crosshair } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { km, type Unit, type UnitPos, type UnitStatus } from '../domain/fleet';
import { pmDue } from '../data/seed2';
import { Tread } from './kit';

const STYLES = { streets: 'https://tiles.openfreemap.org/styles/liberty', light: 'https://tiles.openfreemap.org/styles/positron', bright: 'https://tiles.openfreemap.org/styles/bright' } as const;
const SC: Record<UnitStatus, string> = { moving: '#1f8a4c', idle: '#d98e04', stopped: '#667085', down: '#c0362c' };
const SPEEDUP = 15, TICK = 2000;

function circle(lat: number, lng: number, rKm: number) {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 48; i++) { const a = (i / 48) * 2 * Math.PI; pts.push([lng + (rKm / (111.32 * Math.cos(lat * Math.PI / 180))) * Math.cos(a), lat + (rKm / 110.574) * Math.sin(a)]); }
  return pts;
}
const lowest = (u: Unit) => Math.min(...Object.values(u.tires).map(t => t?.tread32 ?? 99));

export function LiveMap() {
  const { tt, lang, ago } = useT(); const nav = useNavigate();
  const s = useStore(x => x);
  const portal = s.role === 'fleet';
  const [q, setQ] = useState(''); const [fleetF, setFleetF] = useState(portal ? s.portalFleetId ?? '' : '');
  const [statusF, setStatusF] = useState<'all' | UnitStatus>('all');
  const [layers, setLayers] = useState({ trucks: true, trailers: true, techs: !portal, jobs: !portal, fences: true });
  const [style, setStyle] = useState<keyof typeof STYLES>('streets');
  const [sel, setSel] = useState<string>(); const [live, setLive] = useState(true);
  const [pos, setPos] = useState<Record<string, UnitPos>>(() => Object.fromEntries(s.units.filter(u => u.pos).map(u => [u.id, u.pos!])));
  const [events, setEvents] = useState<Array<{ at: string; text: string; unitId: string; bad?: boolean }>>([]);
  const inside = useRef<Record<string, string | undefined>>({});
  const box = useRef<HTMLDivElement>(null); const map = useRef<maplibregl.Map | null>(null); const mk = useRef<Map<string, maplibregl.Marker>>(new Map());
  const fleetName = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '';
  const effectiveFleet = portal ? s.portalFleetId : fleetF;

  const units = useMemo(() => s.units.filter(u => pos[u.id] && (!effectiveFleet || u.fleetId === effectiveFleet)
    && (u.kind === 'trailer' ? layers.trailers : layers.trucks)
    && (statusF === 'all' || pos[u.id].status === statusF)
    && (!q || `${u.number} ${u.make} ${fleetName(u.fleetId)} ${u.plate} ${pos[u.id].place}`.toLowerCase().includes(q.toLowerCase()))), [s.units, pos, effectiveFleet, layers, statusF, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => { const c = { all: 0, moving: 0, idle: 0, stopped: 0, down: 0 }; for (const u of s.units) { const p = pos[u.id]; if (!p || (effectiveFleet && u.fleetId !== effectiveFleet)) continue; c.all++; c[p.status]++; } return c; }, [s.units, pos, effectiveFleet]);
  const jobs = s.jobs.filter(j => layers.jobs && ['new', 'dispatched', 'recorded'].includes(j.status) && j.lat != null && (!effectiveFleet || j.fleetId === effectiveFleet));
  const fences = s.geofences.filter(g => layers.fences && (!effectiveFleet || !g.fleetId || g.fleetId === effectiveFleet) && (!portal || g.fleetId === effectiveFleet));

  // map
  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({ container: box.current, style: STYLES[style], center: [-79.6, 43.65], zoom: 8.4, attributionControl: { compact: true } });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    m.addControl(new maplibregl.FullscreenControl(), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
    map.current = m;
    return () => { mk.current.forEach(x => x.remove()); mk.current.clear(); m.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { map.current?.setStyle(STYLES[style]); }, [style]);

  // geofence polygons (re-added after every style change)
  useEffect(() => {
    const m = map.current; if (!m) return;
    const data = { type: 'FeatureCollection' as const, features: fences.map(g => ({ type: 'Feature' as const, properties: { name: g.name, kind: g.kind }, geometry: { type: 'Polygon' as const, coordinates: [circle(g.lat, g.lng, g.radiusKm)] } })) };
    const draw = () => {
      if (!m.getSource('fences')) {
        m.addSource('fences', { type: 'geojson', data });
        m.addLayer({ id: 'fences-fill', type: 'fill', source: 'fences', paint: { 'fill-color': ['match', ['get', 'kind'], 'restricted', '#c0362c', 'yard', '#2457c5', '#1f8a4c'], 'fill-opacity': 0.12 } });
        m.addLayer({ id: 'fences-line', type: 'line', source: 'fences', paint: { 'line-color': ['match', ['get', 'kind'], 'restricted', '#c0362c', 'yard', '#2457c5', '#1f8a4c'], 'line-width': 1.5, 'line-dasharray': [3, 2] } });
      } else (m.getSource('fences') as maplibregl.GeoJSONSource).setData(data);
    };
    if (m.isStyleLoaded()) draw(); m.on('style.load', draw);
    return () => { m.off('style.load', draw); };
  }, [fences.length, style]); // eslint-disable-line react-hooks/exhaustive-deps

  // markers
  useEffect(() => {
    const m = map.current; if (!m) return;
    const want = new Set<string>();
    const put = (key: string, ll: [number, number], make: () => HTMLElement, update: (el: HTMLElement) => void, anchor: maplibregl.PositionAnchor = 'center') => {
      want.add(key); let x = mk.current.get(key);
      if (!x) { x = new maplibregl.Marker({ element: make(), anchor }).setLngLat(ll).addTo(m); mk.current.set(key, x); } else x.setLngLat(ll);
      update(x.getElement());
    };
    for (const u of units) {
      const p = pos[u.id];
      put(`u:${u.id}`, [p.lng, p.lat], () => { const el = document.createElement('button'); el.className = 'lm-unit'; el.onclick = e => { e.stopPropagation(); setSel(u.id); }; el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2 20 21 12 17 4 21z"/></svg><span></span>'; return el; },
        el => { el.style.setProperty('--c', SC[p.status]); el.classList.toggle('on', sel === u.id); el.classList.toggle('down', p.status === 'down'); el.classList.toggle('trailer', u.kind === 'trailer'); (el.querySelector('svg') as SVGElement).style.transform = `rotate(${p.status === 'moving' ? p.heading : 0}deg)`; el.classList.toggle('moving', p.status === 'moving'); el.querySelector('span')!.textContent = u.number; });
    }
    if (layers.techs && !portal) for (const t of s.techs) put(`t:${t.id}`, [t.lng, t.lat], () => { const el = document.createElement('div'); el.className = 'mk-tech'; return el; }, el => { el.style.setProperty('--c', t.color); const ini = t.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2); el.replaceChildren(Object.assign(document.createElement('i'), { textContent: ini, ariaHidden: 'true' }), Object.assign(document.createElement('span'), { textContent: `${t.name} · ${t.truck}` })); el.setAttribute('aria-label', `${t.name} · ${t.truck}`); el.setAttribute('role', 'img'); }, 'left');
    for (const j of jobs) put(`j:${j.id}`, [j.lng!, j.lat!], () => { const el = document.createElement('button'); el.className = 'mk-job'; el.onclick = e => { e.stopPropagation(); if (!portal) nav(`/jobs/${j.id}`); }; return el; }, el => { el.style.setProperty('--c', j.priority === 'urgent' ? '#c0362c' : '#d98e04'); el.replaceChildren(Object.assign(document.createElement('span'), { textContent: `#${j.number}` })); el.setAttribute('aria-label', `#${j.number}`); el.title = `${j.description ?? ''} · ${j.location ?? ''}`; }, 'bottom');
    for (const [k, x] of mk.current) if (!want.has(k)) { x.remove(); mk.current.delete(k); }
  }, [units, pos, sel, layers, jobs.length, s.techs]); // eslint-disable-line react-hooks/exhaustive-deps

  // fit once to what is visible, and when the company filter changes
  useEffect(() => {
    const m = map.current; if (!m) return;
    const pts = units.map(u => [pos[u.id].lng, pos[u.id].lat] as [number, number]); if (!pts.length) return;
    const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    m.fitBounds(b, { padding: 70, maxZoom: 12, duration: 600 });
  }, [effectiveFleet]); // eslint-disable-line react-hooks/exhaustive-deps

  // live playback + geofence events
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setPos(prev => {
      const next: Record<string, UnitPos> = {}; const evs: typeof events = []; const now = new Date().toISOString();
      for (const [id, p] of Object.entries(prev)) {
        if (p.status !== 'moving') { next[id] = p; continue; }
        const d = (p.speedKmh * (TICK / 3.6e6) * SPEEDUP); const h = p.heading * Math.PI / 180;
        const lat = p.lat + (d / 110.574) * Math.cos(h), lng = p.lng + (d / (111.32 * Math.cos(p.lat * Math.PI / 180))) * Math.sin(h);
        next[id] = { ...p, lat, lng, speedKmh: Math.max(70, Math.min(105, p.speedKmh + Math.round((Math.random() - 0.5) * 6))), at: now };
      }
      for (const u of s.units) {
        const p = next[u.id]; if (!p) continue;
        const g = s.geofences.find(f => km(p.lat, p.lng, f.lat, f.lng) <= f.radiusKm);
        const was = inside.current[u.id];
        if (was !== g?.id && Object.keys(inside.current).length) {
          if (g) evs.push({ at: now, unitId: u.id, bad: g.kind === 'restricted', text: g.kind === 'restricted' ? `${u.number} entered ${g.name}` : `${u.number} arrived at ${g.name}` });
          else if (was) evs.push({ at: now, unitId: u.id, text: `${u.number} left ${s.geofences.find(f => f.id === was)?.name}` });
        }
        inside.current[u.id] = g?.id;
      }
      if (evs.length) setEvents(e => [...evs, ...e].slice(0, 30));
      return next;
    }), TICK);
    return () => clearInterval(t);
  }, [live, s.units, s.geofences]);
  useEffect(() => { // first pass: who is already inside a fence (no alerts for that)
    for (const u of s.units) { const p = pos[u.id]; if (p) inside.current[u.id] = s.geofences.find(f => km(p.lat, p.lng, f.lat, f.lng) <= f.radiusKm)?.id; }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const unit = s.units.find(u => u.id === sel); const up = unit ? pos[unit.id] : undefined;
  const driver = s.drivers.find(d => d.id === unit?.driverId);
  const pmItems = unit ? s.pm.filter(p => p.unitId === unit.id).map(p => ({ p, d: pmDue(p, unit) })).sort((a, b) => b.d.pct - a.d.pct) : [];
  const nearest = up ? [...s.techs].map(t => ({ t, d: km(up.lat, up.lng, t.lat, t.lng) })).sort((a, b) => a.d - b.d)[0] : undefined;
  const focus = (u: Unit) => { setSel(u.id); const p = pos[u.id]; map.current?.flyTo({ center: [p.lng, p.lat], zoom: 12.5, speed: 1.6 }); };
  const roadCall = () => {
    if (!unit || !up) return;
    if (portal) { actions.addRequest({ channel: 'portal', from: `${fleetName(unit.fleetId)} (portal)`, fleetId: unit.fleetId, text: `Unit ${unit.number} needs a road call at ${up.place}`, guess: { unit: unit.number, location: up.place, type: 'road_call' } }); setEvents(e => [{ at: new Date().toISOString(), unitId: unit.id, text: `Road call requested for ${unit.number}` }, ...e]); return; }
    const jid = actions.createJob({ fleetId: unit.fleetId, unit: unit.number, unitId: unit.id, type: 'road_call', priority: 'urgent', location: up.place, lat: up.lat, lng: up.lng, description: 'Road call from live map', techName: nearest?.t.name, scheduledAt: new Date().toISOString() });
    setPos(p => ({ ...p, [unit.id]: { ...p[unit.id], status: 'down', speedKmh: 0 } }));
    nav(`/jobs/${jid}`);
  };

  return (
    <div className="lm">
      <div className="lm-bar">
        <label className="lm-search"><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={tt('Unit, plate, make or place…', 'Unité, plaque, marque ou lieu…')} /></label>
        {!portal && <select className="lm-fleet" value={fleetF} onChange={e => setFleetF(e.target.value)} aria-label={tt('Company', 'Entreprise')}>
          <option value="">{tt(`All companies (${s.units.filter(u => u.pos).length} units)`, `Toutes les entreprises (${s.units.filter(u => u.pos).length} unités)`)}</option>
          {s.fleets.map(f => <option key={f.id} value={f.id}>{f.name} ({s.units.filter(u => u.fleetId === f.id).length})</option>)}
        </select>}
        <div className="seg lm-status">{(['all', 'moving', 'idle', 'stopped', 'down'] as const).map(k => <button key={k} className={statusF === k ? 'on' : ''} onClick={() => setStatusF(k)}>{k !== 'all' && <i style={{ background: SC[k] }} />}{{ all: tt('All', 'Tous'), moving: tt('Moving', 'En route'), idle: tt('Idle', 'Ralenti'), stopped: tt('Stopped', 'Arrêté'), down: tt('Down', 'En panne') }[k]} <b>{counts[k]}</b></button>)}</div>
        <div className="lm-right">
          <details className="lm-layers"><summary className="btn sm"><Layers size={15} />{tt('Layers', 'Calques')}</summary>
            <div className="lm-pop">
              {([['trucks', tt('Tractors and trucks', 'Tracteurs et camions')], ['trailers', tt('Trailers', 'Remorques')], ...(portal ? [] : [['techs', tt('Technicians', 'Techniciens')], ['jobs', tt('Open jobs', 'Travaux ouverts')]]), ['fences', tt('Geofences', 'Zones')]] as Array<[keyof typeof layers, string]>).map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={layers[k]} onChange={e => setLayers({ ...layers, [k]: e.target.checked })} />{l}</label>)}
              <div className="muted small" style={{ marginTop: 8 }}>{tt('Map style', 'Style de carte')}</div>
              <div className="seg">{(['streets', 'light', 'bright'] as const).map(k => <button key={k} className={style === k ? 'on' : ''} onClick={() => setStyle(k)}>{{ streets: tt('Streets', 'Rues'), light: tt('Light', 'Clair'), bright: tt('Bright', 'Vif') }[k]}</button>)}</div>
            </div></details>
          <button className={`btn sm ${live ? 'live-on' : ''}`} onClick={() => setLive(l => !l)} title={tt(`Demo plays positions back at ${SPEEDUP}x speed. The hosted app shows real telematics positions.`, `La démo rejoue les positions à ${SPEEDUP}x.`)}><Radio size={15} />{live ? tt('Live', 'En direct') : tt('Paused', 'En pause')}</button>
        </div>
      </div>
      <div className="lm-body">
        <aside className="lm-list">
          <div className="lm-list-h">{units.length} {tt('units', 'unités')}{effectiveFleet ? ` · ${fleetName(effectiveFleet)}` : ''}</div>
          <div className="lm-items">
            {[...units].sort((a, b) => ['down', 'moving', 'idle', 'stopped'].indexOf(pos[a.id].status) - ['down', 'moving', 'idle', 'stopped'].indexOf(pos[b.id].status) || a.number.localeCompare(b.number)).map(u => { const p = pos[u.id]; return (
              <button key={u.id} className={`lm-item ${sel === u.id ? 'on' : ''}`} onClick={() => focus(u)}>
                <span className="lm-dot" style={{ background: SC[p.status] }} />
                <span className="grow"><b>{u.number}</b> <span className="muted small">{u.kind === 'trailer' ? tt('Trailer', 'Remorque') : u.make}</span>
                  <span className="block small muted">{!effectiveFleet && `${fleetName(u.fleetId)} · `}{p.place}</span></span>
                <span className="lm-spd">{p.status === 'moving' ? `${p.speedKmh} km/h` : p.status === 'down' ? tt('DOWN', 'PANNE') : ago(p.at)}</span>
              </button>); })}
            {!units.length && <div className="muted" style={{ padding: 16 }}>{tt('No units match.', 'Aucune unité.')}</div>}
          </div>
          <div className="lm-events"><div className="lm-list-h"><CircleAlert size={14} />{tt('Geofence and status alerts', 'Alertes de zones et d’état')}</div>
            {events.length ? events.slice(0, 8).map((e, i) => <button key={i} className={`lm-ev ${e.bad ? 'bad' : ''}`} onClick={() => { const u = s.units.find(x => x.id === e.unitId); if (u) focus(u); }}><span className="muted small">{new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>{e.text}</button>)
              : <div className="muted small" style={{ padding: '6px 12px 12px' }}>{tt('Arrivals at yards, departures and entries into restricted zones appear here as they happen.', 'Les arrivées, départs et entrées en zone interdite apparaissent ici.')}</div>}
          </div>
        </aside>
        <div className="lm-mapwrap">
          <div ref={box} className="lm-map" />
          <div className="lm-legend">{(['moving', 'idle', 'stopped', 'down'] as const).map(k => <span key={k}><i style={{ background: SC[k] }} />{{ moving: tt('Moving', 'En route'), idle: tt('Idle', 'Ralenti'), stopped: tt('Stopped', 'Arrêté'), down: tt('Down', 'En panne') }[k]}</span>)}{layers.fences && <span><i className="fence" />{tt('Geofence', 'Zone')}</span>}</div>
          {unit && up && <div className="lm-card">
            <div className="lm-card-h"><span className="lm-dot" style={{ background: SC[up.status] }} /><b>{unit.number}</b><span className="muted small">{fleetName(unit.fleetId)}</span><button className="icon-btn" aria-label="Close" onClick={() => setSel(undefined)}><X size={16} /></button></div>
            <div className="lm-card-b">
              <div className="lm-kv"><span><Navigation size={13} />{tt('Location', 'Lieu')}</span><b>{up.place}</b>
                <span><Gauge size={13} />{tt('Speed', 'Vitesse')}</span><b>{up.speedKmh} km/h · {{ moving: tt('moving', 'en route'), idle: tt('idling', 'ralenti'), stopped: tt('stopped', 'arrêté'), down: tt('down, needs service', 'en panne') }[up.status]}</b>
                <span><User size={13} />{tt('Driver', 'Chauffeur')}</span><b>{driver ? `${driver.name} · ${tt('score', 'score')} ${driver.score}` : '—'}</b>
                <span><Truck size={13} />{tt('Vehicle', 'Véhicule')}</span><b>{unit.make} {unit.year}{unit.odometerKm ? ` · ${unit.odometerKm.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA')} km` : ''}</b>
                <span><MapPin size={13} />{tt('Updated', 'Mis à jour')}</span><b>{ago(up.at)}</b></div>
              <div className="lm-mini"><span>{tt('Lowest tread', 'Usure min.')} <Tread v={lowest(unit)} /></span>{pmItems[0] && <span className={pmItems[0].d.overdue ? 'flag' : pmItems[0].d.soon ? 'warn-t' : 'muted'}>{pmItems[0].p.task}: {pmItems[0].d.dueText}</span>}</div>
              {!portal && nearest && <div className="muted small"><Wrench size={12} /> {tt('Nearest technician', 'Technicien le plus proche')}: <b>{nearest.t.name}</b> · {nearest.d.toFixed(0)} km</div>}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn primary sm" onClick={roadCall}><Siren size={14} />{portal ? tt('Request road call', 'Demander un dépannage') : tt('Create road call', 'Créer un dépannage')}</button>
                <button className="btn sm" onClick={() => nav(`/units/${unit.id}`)}>{tt('Unit record', 'Fiche')}</button>
                <button className="btn sm ghost" onClick={() => map.current?.flyTo({ center: [up.lng, up.lat], zoom: 14 })}><Crosshair size={14} /></button>
              </div>
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}
