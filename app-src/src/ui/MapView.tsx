// marker text is user data: always set with textContent, never innerHTML
// Live map of technicians and jobs. Vector street map (MapLibre GL + OpenFreeMap "liberty" style: free, no API key,
// commercial use allowed). Crisp at any zoom, with roads, highway shields and labels like a consumer map app.
import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Job } from '../domain/types';
import type { Technician } from '../domain/fleet';

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
type Line = { from: [number, number]; to: [number, number]; color: string };

function jobEl(j: Job, selected: boolean, onClick?: () => void) {
  const el = document.createElement('button');
  const c = j.priority === 'urgent' ? '#c0362c' : j.type === 'yard_check' ? '#2457c5' : j.type === 'shop' ? '#6941c6' : '#d98e04';
  el.className = `mk-job${selected ? ' on' : ''}`; el.style.setProperty('--c', c);
  el.setAttribute('aria-label', `${j.unit || '#' + j.number}, job ${j.number}`); el.replaceChildren(Object.assign(document.createElement('span'), { textContent: j.unit || '#' + j.number }));
  if (onClick) el.onclick = e => { e.stopPropagation(); onClick(); };
  return el;
}
function techEl(t: Technician) {
  const el = document.createElement('div');
  el.className = 'mk-tech'; el.style.setProperty('--c', t.color);
  const ini = t.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  el.replaceChildren(Object.assign(document.createElement('i'), { textContent: ini, ariaHidden: 'true' }), Object.assign(document.createElement('span'), { textContent: `${t.name} · ${t.truck}` }));
  el.setAttribute('aria-label', `${t.name} · ${t.truck}`); el.setAttribute('role', 'img');
  return el;
}

export function MapView({ techs, jobs, selectedJob, onJob, height = 360, lines }: { techs: Technician[]; jobs: Job[]; selectedJob?: string; onJob?: (id: string) => void; height?: number; lines?: Line[] }) {
  const box = useRef<HTMLDivElement>(null); const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]); const fitted = useRef(false);

  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({ container: box.current, style: STYLE, center: [-79.6, 43.65], zoom: 8.6, cooperativeGestures: true, attributionControl: { compact: true } });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.addControl(new maplibregl.FullscreenControl(), 'top-right');
    m.on('load', () => { m.addSource('links', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); m.addLayer({ id: 'links', type: 'line', source: 'links', paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [2, 1.5] } }); });
    map.current = m;
    return () => { m.remove(); map.current = null; fitted.current = false; };
  }, []);

  useEffect(() => {
    const m = map.current; if (!m) return;
    markers.current.forEach(x => x.remove()); markers.current = [];
    for (const j of jobs) if (j.lat != null && j.lng != null) markers.current.push(new maplibregl.Marker({ element: jobEl(j, j.id === selectedJob, onJob ? () => onJob(j.id) : undefined), anchor: 'bottom' }).setLngLat([j.lng, j.lat]).setPopup(new maplibregl.Popup({ offset: 22, closeButton: false }).setText(`#${j.number} · ${j.unit ?? ''} ${j.description ?? ''} · ${j.location ?? ''}`)).addTo(m));
    for (const t of techs) markers.current.push(new maplibregl.Marker({ element: techEl(t), anchor: 'left' }).setLngLat([t.lng, t.lat]).addTo(m));
    const pts = [...techs.map(t => [t.lng, t.lat]), ...jobs.filter(j => j.lat != null).map(j => [j.lng!, j.lat!])] as Array<[number, number]>;
    if (pts.length && !fitted.current) {
      const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      m.fitBounds(b, { padding: 50, maxZoom: 12, duration: 0 }); fitted.current = true;
    }
    const setLinks = () => (m.getSource('links') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: (lines ?? []).map(l => ({ type: 'Feature', properties: { color: l.color }, geometry: { type: 'LineString', coordinates: [[l.from[1], l.from[0]], [l.to[1], l.to[0]]] } })) });
    if (m.isStyleLoaded() && m.getSource('links')) setLinks(); else m.once('load', setLinks);
  }, [techs, jobs, selectedJob, onJob, lines]);

  useEffect(() => { const j = jobs.find(x => x.id === selectedJob); if (j?.lat != null && map.current) map.current.easeTo({ center: [j.lng!, j.lat], zoom: Math.max(map.current.getZoom(), 10) }); }, [selectedJob]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="map" style={{ height }} ref={box} />;
}
