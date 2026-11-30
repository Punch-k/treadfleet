// Fleet-management demo data layered on the shop demo: unit positions on real Ontario highway corridors, geofenced
// yards, preventive maintenance, driver inspections (DVIR), drivers and safety events, fuel, vendors, purchase orders,
// shop bays, labour time and asset lifecycle records. All names and numbers are made up.
import type { Bay, Driver, Dvir, FuelEntry, Geofence, PmSchedule, PurchaseOrder, TimeEntry, Unit, UnitPos, Vendor } from '../domain/fleet';
import type { Dataset } from './seed';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

// Approximate highway corridors (lat, lng), west to east / south to north.
const CORRIDORS: Array<{ name: string; pts: Array<[number, number]> }> = [
  { name: 'Hwy 401', pts: [[43.42, -80.45], [43.50, -80.20], [43.58, -79.83], [43.64, -79.65], [43.70, -79.53], [43.73, -79.40], [43.77, -79.25], [43.85, -79.05], [43.89, -78.85]] },
  { name: 'Hwy 403', pts: [[43.17, -80.25], [43.23, -79.97], [43.29, -79.88], [43.41, -79.75], [43.52, -79.70], [43.58, -79.65]] },
  { name: 'QEW', pts: [[43.09, -79.21], [43.17, -79.45], [43.23, -79.72], [43.32, -79.80], [43.41, -79.73], [43.49, -79.665], [43.565, -79.60], [43.62, -79.51], [43.635, -79.44]] },
  { name: 'Hwy 407 ETR', pts: [[43.40, -79.85], [43.52, -79.77], [43.65, -79.68], [43.77, -79.55], [43.82, -79.40], [43.86, -79.25], [43.92, -79.05]] },
  { name: 'Hwy 400', pts: [[43.72, -79.52], [43.80, -79.54], [43.90, -79.57], [44.05, -79.60], [44.20, -79.67], [44.38, -79.69]] },
  { name: 'Hwy 410', pts: [[43.62, -79.67], [43.68, -79.72], [43.74, -79.75], [43.80, -79.78]] },
  { name: 'Hwy 427', pts: [[43.61, -79.55], [43.67, -79.59], [43.73, -79.62], [43.80, -79.63]] },
];
const bearing = (a: [number, number], b: [number, number]) => { const y = Math.sin((b[1] - a[1]) * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180); const x = Math.cos(a[0] * Math.PI / 180) * Math.sin(b[0] * Math.PI / 180) - Math.sin(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.cos((b[1] - a[1]) * Math.PI / 180); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; };
const dir = (h: number) => ['NB', 'EB', 'EB', 'SB', 'SB', 'WB', 'WB', 'NB'][Math.floor(((h + 22.5) % 360) / 45)];

/** A point along a corridor and its direction of travel. */
export function onCorridor(r: () => number): { lat: number; lng: number; heading: number; place: string } {
  const c = CORRIDORS[Math.floor(r() * CORRIDORS.length)];
  const i = Math.floor(r() * (c.pts.length - 1)); const t = r();
  const a = c.pts[i], b = c.pts[i + 1]; const fwd = r() < 0.5;
  const lat = a[0] + (b[0] - a[0]) * t, lng = a[1] + (b[1] - a[1]) * t;
  const heading = fwd ? bearing(a, b) : bearing(b, a);
  return { lat, lng, heading, place: `${c.name} ${dir(heading)}` };
}

export interface FleetExtras { geofences: Geofence[]; pm: PmSchedule[]; dvirs: Dvir[]; drivers: Driver[]; fuel: FuelEntry[]; vendors: Vendor[]; pos: PurchaseOrder[]; bays: Bay[]; time: TimeEntry[] }

export function extendDemo(ds: Dataset, fleetGeo: Record<string, { lat: number; lng: number }>, now = Date.now()): FleetExtras {
  const r = rng(20261130); let n = 0; const id = (p: string) => `${p}_x${(++n).toString(36)}`;
  const iso = (t: number) => new Date(t).toISOString(); const DAY = 864e5;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));

  const geofences: Geofence[] = ds.fleets.map(f => ({ id: id('gf'), name: `${f.name} yard`, lat: fleetGeo[f.id].lat, lng: fleetGeo[f.id].lng, radiusKm: 0.6, fleetId: f.id, kind: 'yard' as const }));
  geofences.push({ id: id('gf'), name: `${ds.company.name} shop`, lat: 43.605, lng: -79.655, radiusKm: 0.4, kind: 'customer' });
  geofences.push({ id: id('gf'), name: 'Downtown Toronto (no-truck zone)', lat: 43.648, lng: -79.382, radiusKm: 1.6, kind: 'restricted' });

  // Drivers per fleet
  const first = ['Amir', 'Dana', 'Joel', 'Priti', 'Ken', 'Rosa', 'Malik', 'Sofia', 'Tom', 'Grace', 'Raj', 'Nadia', 'Leo', 'Hana', 'Owen', 'Ines', 'Victor', 'Maya', 'Ben', 'Chloe', 'Arjun', 'Elena', 'Sam', 'Zoe', 'Paul', 'Lina', 'Omar', 'Ruth', 'Ivan', 'Kira'];
  const last = ['K.', 'W.', 'M.', 'S.', 'L.', 'F.', 'B.', 'R.', 'T.', 'N.', 'D.', 'P.', 'G.', 'H.', 'C.'];
  const drivers: Driver[] = [];
  for (const f of ds.fleets) {
    const tractors = ds.units.filter(u => u.fleetId === f.id && u.kind !== 'trailer');
    for (const u of tractors) {
      const evs: Driver['events'] = Array.from({ length: int(0, 9) }, () => ({ at: iso(now - int(1, 30) * DAY), kind: pick(['hard_brake', 'speeding', 'idling', 'harsh_corner'] as const), unitId: u.id }));
      const d: Driver = { id: id('dr'), fleetId: f.id, name: `${pick(first)} ${pick(last)}`, phone: `(905) 555-${int(1000, 9999)}`, licenceClass: 'AZ', licenceExpires: iso(now + int(-20, 900) * DAY).slice(0, 10), score: Math.max(55, 100 - evs.length * 4 - int(0, 6)), events: evs, incidents: [] };
      if (r() < 0.12) d.incidents.push({ id: id('in'), at: iso(now - int(3, 80) * DAY), unitId: u.id, summary: pick(['Minor backing contact at customer dock', 'Curb strike, steer tire sidewall damage', 'Mirror damage in yard', 'Trailer tire blowout, no injuries']), claimStatus: pick(['open', 'filed', 'closed'] as const), costCents: int(400, 6800) * 100 });
      drivers.push(d); u.driverId = d.id;
    }
  }

  // Positions, lifecycle, documents
  const down = new Map(ds.jobs.filter(j => j.type === 'road_call' && ['new', 'dispatched', 'recorded'].includes(j.status) && j.unitId && j.lat).map(j => [j.unitId!, j]));
  for (const u of ds.units) {
    const g = fleetGeo[u.fleetId]; let p: UnitPos;
    const dj = down.get(u.id); const roll = r();
    if (dj) p = { lat: dj.lat!, lng: dj.lng!, heading: int(0, 359), speedKmh: 0, status: 'down', at: iso(now - int(5, 40) * 60e3), place: dj.location };
    else if (roll < 0.55) { const c = onCorridor(r); p = { lat: c.lat, lng: c.lng, heading: c.heading, speedKmh: int(78, 104), status: 'moving', at: iso(now - int(5, 60) * 1e3), place: c.place }; }
    else if (roll < 0.72) { const c = onCorridor(r); p = { lat: c.lat + (r() - 0.5) * 0.01, lng: c.lng + (r() - 0.5) * 0.01, heading: c.heading, speedKmh: 0, status: 'idle', at: iso(now - int(2, 25) * 60e3), place: `Near ${c.place}` }; }
    else p = { lat: g.lat + (r() - 0.5) * 0.006, lng: g.lng + (r() - 0.5) * 0.006, heading: int(0, 359), speedKmh: 0, status: 'stopped', at: iso(now - int(30, 600) * 60e3), place: `${ds.fleets.find(f => f.id === u.fleetId)?.name} yard` };
    u.pos = p;
    const y = u.year ?? 2020;
    u.vin = `${u.kind === 'trailer' ? '1GR' : pick(['1FU', '4V4', '1XK', '1XP', '3HS'])}${Array.from({ length: 14 }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789'[int(0, 32)]).join('')}`;
    u.plate = u.plate ?? `${'ABCDEFGHJK'[int(0, 9)]}${'ABCDEFGHJK'[int(0, 9)]}${int(10000, 99999)}`;
    u.acquiredAt = `${y}-${String(int(1, 12)).padStart(2, '0')}-15`;
    u.purchaseCents = (u.kind === 'trailer' ? int(42, 78) : int(145, 210)) * 100000;
    u.warrantyUntil = `${y + (u.kind === 'trailer' ? 5 : 3)}-${u.acquiredAt.slice(5, 7)}-15`;
    u.disposeAt = `${y + (u.kind === 'trailer' ? 15 : 8)}-06-30`;
    u.regExpires = iso(now + int(-10, 330) * DAY).slice(0, 10);
    u.engineHours = u.kind === 'trailer' ? undefined : Math.round((u.odometerKm ?? 300000) / 62);
    u.docs = [
      { id: id('doc'), name: `Ownership and registration ${u.number}`, kind: 'registration', addedAt: u.acquiredAt },
      { id: id('doc'), name: 'Annual safety inspection (CVIP) certificate', kind: 'inspection', addedAt: iso(now - int(20, 300) * DAY).slice(0, 10) },
      { id: id('doc'), name: `${u.make} operator manual`, kind: 'manual', addedAt: u.acquiredAt },
      { id: id('doc'), name: 'Wheel-end torque chart (hub-piloted)', kind: 'manual', addedAt: u.acquiredAt },
    ];
  }

  // Preventive maintenance
  const pm: PmSchedule[] = [];
  for (const u of ds.units) {
    if (u.kind === 'trailer') {
      pm.push({ id: id('pm'), unitId: u.id, task: 'Annual safety inspection (CVIP)', everyDays: 365, lastAt: iso(now - int(30, 380) * DAY) });
      pm.push({ id: id('pm'), unitId: u.id, task: 'Brake and wheel-end inspection', everyDays: 90, lastAt: iso(now - int(5, 110) * DAY) });
      continue;
    }
    const odo = u.odometerKm ?? 300000, hrs = u.engineHours ?? 5000;
    pm.push({ id: id('pm'), unitId: u.id, task: 'Engine oil and filters', everyKm: 40000, lastKm: odo - int(2000, 44000) });
    pm.push({ id: id('pm'), unitId: u.id, task: 'Tire rotation and alignment check', everyKm: 80000, lastKm: odo - int(5000, 90000) });
    pm.push({ id: id('pm'), unitId: u.id, task: 'Annual safety inspection (CVIP)', everyDays: 365, lastAt: iso(now - int(30, 380) * DAY) });
    pm.push({ id: id('pm'), unitId: u.id, task: 'Air dryer and brake service', everyHours: 1500, lastHours: hrs - int(100, 1650) });
  }

  // Driver inspections: last 5 days, some with defects
  const ITEMS = ['Tires and wheels', 'Lug nuts', 'Brakes and air lines', 'Lights and reflectors', 'Coupling devices', 'Steering', 'Horn and wipers', 'Mirrors', 'Fluid leaks'];
  const DEFECT = { 'Tires and wheels': 'Drive tire low on tread, about 4/32', 'Lug nuts': 'Rust trail at two lug nuts, steer right', 'Brakes and air lines': 'Air leak audible at trailer gladhand', 'Lights and reflectors': 'Left marker light out', 'Fluid leaks': 'Small oil seep at rear axle' } as Record<string, string>;
  const dvirs: Dvir[] = [];
  for (const u of ds.units.filter(x => x.kind !== 'trailer')) for (let d = 0; d < 5; d++) {
    if (r() < 0.55) continue;
    const bad = r() < 0.12 ? pick(Object.keys(DEFECT)) : undefined;
    dvirs.push({ id: id('dv'), unitId: u.id, fleetId: u.fleetId, driver: drivers.find(x => x.id === u.driverId)?.name ?? 'Driver', at: iso(now - d * DAY - int(5, 8) * 3600e3), odometerKm: (u.odometerKm ?? 0) - d * int(300, 700),
      items: ITEMS.map(item => ({ item, ok: item !== bad, note: item === bad ? DEFECT[item] : undefined })), status: bad ? (d > 2 ? 'converted' : 'open') : 'no_defects' });
  }

  // Fuel: every 2-4 days per tractor for 30 days, with a few flags
  const fuel: FuelEntry[] = [];
  for (const u of ds.units.filter(x => x.kind !== 'trailer')) {
    let odo = (u.odometerKm ?? 300000) - 30 * 520;
    for (let t = now - 30 * DAY; t < now; t += int(2, 4) * DAY) {
      const km = int(900, 1700); odo += km; const litres = Math.round(km * (0.33 + r() * 0.08));
      const e: FuelEntry = { id: id('fu'), fleetId: u.fleetId, unitId: u.id, at: iso(t), litres, cents: Math.round(litres * (158 + int(0, 22))), odometerKm: odo, vendor: pick(['Petro-Pass Mississauga', 'Flying J Milton', 'Husky Cambridge', 'Esso Cardlock Oakville', 'Pioneer Brampton']), card: `•••• ${int(1000, 9999)}` };
      if (r() < 0.025) { e.litres = int(820, 980); e.cents = e.litres * 172; e.flag = 'Litres exceed tank capacity (two tanks, 800 L)'; }
      else if (r() < 0.02) e.flag = 'Purchase 140 km from the unit\'s position at that time';
      fuel.push(e);
    }
  }

  // Vendors and purchase orders
  const tires = ds.prices.filter(p => p.kind === 'tire');
  const vendors: Vendor[] = [
    { id: id('vn'), name: 'Northern Tire Distributors', email: 'orders@northerntire.example', phone: '(905) 555-0301', leadDays: 2, prices: Object.fromEntries(tires.map(p => [p.id, Math.round(p.priceCents * (0.66 + r() * 0.06))])) },
    { id: id('vn'), name: 'Lakeshore Wholesale Tire', email: 'sales@lakeshorewholesale.example', phone: '(416) 555-0322', leadDays: 1, prices: Object.fromEntries(tires.map(p => [p.id, Math.round(p.priceCents * (0.68 + r() * 0.06))])) },
    { id: id('vn'), name: 'Retread Partners Ontario', email: 'casings@retreadpartners.example', phone: '(519) 555-0377', leadDays: 5, prices: Object.fromEntries(tires.filter(p => /retread/i.test(p.description)).map(p => [p.id, Math.round(p.priceCents * 0.6)])) },
  ];
  const pos: PurchaseOrder[] = [
    { id: id('po'), number: 3101, vendorId: vendors[0].id, status: 'received', createdAt: iso(now - 9 * DAY), lines: tires.slice(0, 2).map(p => ({ priceItemId: p.id, qty: 8, costCents: vendors[0].prices[p.id], location: 'Shop' })) },
    { id: id('po'), number: 3102, vendorId: vendors[1].id, status: 'sent', createdAt: iso(now - 1 * DAY), lines: tires.slice(2, 4).map(p => ({ priceItemId: p.id, qty: 6, costCents: vendors[1].prices[p.id], location: 'Shop' })) },
  ];

  const bays: Bay[] = [{ id: 'bay1', name: 'Bay 1' }, { id: 'bay2', name: 'Bay 2' }, { id: 'bay3', name: 'Bay 3 (heavy)' }];
  for (const j of ds.jobs.filter(x => x.type === 'shop')) (j as { bayId?: string }).bayId = pick(bays).id;

  const time: TimeEntry[] = ds.jobs.filter(j => j.startedAt && j.completedAt && Date.parse(j.completedAt) > now - 3 * DAY).flatMap(j => {
    const a = Date.parse(j.startedAt!), b = Date.parse(j.completedAt!); const mid = a + (b - a) * 0.35;
    return [{ id: id('te'), jobId: j.id, techName: j.techName ?? '', task: 'Travel and set-up', start: iso(a), end: iso(mid) }, { id: id('te'), jobId: j.id, techName: j.techName ?? '', task: 'Tire work and torque', start: iso(mid), end: iso(b) }];
  });

  return { geofences, pm, dvirs, drivers, fuel, vendors, pos, bays, time };
}

/** Due state of a PM task for a unit. */
export function pmDue(p: PmSchedule, u: Unit, now = Date.now()): { pct: number; dueText: string; overdue: boolean; soon: boolean } {
  const parts: Array<{ pct: number; text: string }> = [];
  if (p.everyKm && p.lastKm != null && u.odometerKm != null) { const left = p.lastKm + p.everyKm - u.odometerKm; parts.push({ pct: (u.odometerKm - p.lastKm) / p.everyKm, text: left < 0 ? `${(-left).toLocaleString()} km overdue` : `in ${left.toLocaleString()} km` }); }
  if (p.everyHours && p.lastHours != null && u.engineHours != null) { const left = p.lastHours + p.everyHours - u.engineHours; parts.push({ pct: (u.engineHours - p.lastHours) / p.everyHours, text: left < 0 ? `${-left} h overdue` : `in ${left} engine h` }); }
  if (p.everyDays && p.lastAt) { const age = (now - Date.parse(p.lastAt)) / 864e5; const left = Math.round(p.everyDays - age); parts.push({ pct: age / p.everyDays, text: left < 0 ? `${-left} days overdue` : `in ${left} days` }); }
  const worst = parts.sort((a, b) => b.pct - a.pct)[0] ?? { pct: 0, text: '—' };
  return { pct: worst.pct, dueText: worst.text, overdue: worst.pct >= 1, soon: worst.pct >= 0.85 && worst.pct < 1 };
}
