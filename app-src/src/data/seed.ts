// Realistic demo shop, generated deterministically. All names, units and prices are made up.
import type { Company, Fleet, Job, JobLine, PriceItem, TorqueRecord } from '../domain/types';
import { localExtract } from '../domain/localExtract';
import { extendDemo, onCorridor, type FleetExtras } from './seed2';
import { positionsFor, posKey, DEFAULT_RULES, type Casing, type Payment, type Request, type StockLevel, type Technician, type Unit, type AxleConfig, type Rule, type StockMove, type Quote } from '../domain/fleet';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
const r = rng(20261123);
const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
let n = 0; const id = (p: string) => `${p}_${(++n).toString(36)}`;
const iso = (t: number) => new Date(t).toISOString();
const DAY = 864e5;

export interface Dataset {
  company: Company; fleets: Fleet[]; prices: PriceItem[]; jobs: Job[]; units: Unit[]; techs: Technician[];
  stock: StockLevel[]; moves: StockMove[]; casings: Casing[]; requests: Request[]; payments: Payment[]; rules: Rule[]; quotes: Quote[];
}
export type FullDataset = Dataset & FleetExtras;

export function buildDemo(now = Date.now()): FullDataset {
  n = 0;
  const company: Company = { id: id('c'), name: 'Prairie Tire Service', province: 'ON', gstNumber: '123456789 RT0001', invoicePrefix: 'INV-', nextInvoiceNo: 1000, defaultLang: 'en', phone: '(905) 555-0199', address: '2150 Dunwin Dr, Mississauga, ON', email: 'office@prairietire.example', retorqueKm: 80 };

  const P = (kind: PriceItem['kind'], code: string, description: string, price: number, extra: Partial<PriceItem> = {}): PriceItem =>
    ({ id: id('p'), kind, code, description, unit: 'each', priceCents: Math.round(price * 100), aliases: [], taxable: true, ...extra });
  const prices: PriceItem[] = [
    P('tire', 'ST-11225-16', '11R22.5 16-ply steer', 612, { size: '11R22.5', aliases: ['steer tire', 'pneu directeur'] }),
    P('tire', 'DR-11225-16', '11R22.5 16-ply drive', 589, { size: '11R22.5', aliases: ['drive tire'] }),
    P('tire', 'ST-29575-16', '295/75R22.5 16-ply all-position', 545, { size: '295/75R22.5' }),
    P('tire', 'DR-29575-16', '295/75R22.5 16-ply drive', 529, { size: '295/75R22.5', aliases: ['drive'] }),
    P('tire', 'TR-11245-14', '11R24.5 14-ply trailer', 498, { size: '11R24.5', aliases: ['trailer tire'] }),
    P('tire', 'TR-29575-RT', '295/75R22.5 retread (drive)', 289, { size: '295/75R22.5', aliases: ['retread', 'recap'] }),
    P('tire', 'WB-44545-20', '445/50R22.5 wide-base', 865, { size: '445/50R22.5', aliases: ['super single', 'wide base'] }),
    P('service', 'RC', 'Road call', 95, { unit: 'job', aliases: ['road call', 'service call', 'appel de service'] }),
    P('service', 'RC-AH', 'After-hours surcharge', 85, { unit: 'job', aliases: ['after hours', 'night call'] }),
    P('labour', 'LAB', 'Labour', 126, { unit: 'hour', aliases: ['labour', 'labor', "main-d'œuvre"] }),
    P('service', 'MNT', 'Mount and torque', 0, { aliases: ['mount'] }),
    P('service', 'REP', 'Flat repair (patch/plug)', 45, { aliases: ['repair', 'flat repair', 'réparation'] }),
    P('service', 'VLV', 'Valve stem', 12, { aliases: ['valve'] }),
    P('service', 'YC', 'Yard check, per unit', 18, { aliases: ['yard check', 'inspection'] }),
    P('fee', 'ENV', 'Tire disposal fee', 6.5, { aliases: ['disposal', 'eco fee'] }),
    P('credit', 'CASING-11', 'Casing credit 11R22.5', 40, { size: '11R22.5', aliases: ['casing'] }),
    P('credit', 'CASING-295', 'Casing credit 295/75R22.5', 35, { size: '295/75R22.5', aliases: ['casing'] }),
  ];
  const byCode = (c: string) => prices.find(p => p.code === c)!;

  const fleetDefs: Array<[string, string, boolean, string | undefined, string, number, number, number]> = [
    ['Northline Freight', 'ap@northline.example', true, '^\\d{5}$', 'PO is 5 digits', 43.61, -79.69, 9],
    ['Prairie Haul', 'billing@prairiehaul.example', false, undefined, 'Net 15', 43.72, -79.76, 7],
    ['Westbound Logistics', 'invoices@westbound.example', true, '^WB-\\d+$', 'PO starts with WB-', 43.53, -79.87, 8],
    ['Lakeshore Carriers', 'payables@lakeshore.example', true, undefined, 'PO on every invoice', 43.64, -79.37, 6],
    ['Maple Route Transport', 'ap@mapleroute.example', false, undefined, '', 43.84, -79.51, 5],
    ['Escarpment Bulk', 'office@escarpment.example', true, '^EB\\d{4}$', 'PO like EB1234', 43.24, -79.86, 5],
  ];
  const fleets: Fleet[] = fleetDefs.map(([name, apEmail, poRequired, poPattern, notes], i) => ({ id: id('f'), name, apEmail, poRequired, poPattern, notes, phone: `(905) 555-01${String(70 + i)}`, contact: ['Amir K.', 'Dana W.', 'Joel M.', 'Priti S.', 'Ken L.', 'Rosa F.'][i] }));
  const fleetGeo = Object.fromEntries(fleets.map((f, i) => [f.id, { lat: fleetDefs[i][5], lng: fleetDefs[i][6] }]));

  // Units with tires and 12 weeks of tread readings
  const units: Unit[] = [];
  fleets.forEach((f, fi) => {
    const count = fleetDefs[fi][7];
    for (let k = 0; k < count; k++) {
      const trailer = k % 3 === 2;
      const config: AxleConfig = trailer ? 'trailer_tandem' : (k % 4 === 3 ? 'tractor_4x2' : 'tractor_6x4');
      const number = trailer ? `T${int(100, 899)}` : String(int(1000, 9899));
      const u: Unit = { id: id('u'), fleetId: f.id, number, kind: trailer ? 'trailer' : 'tractor', config, make: trailer ? pick(['Great Dane', 'Utility', 'Manac', 'Wabash']) : pick(['Freightliner Cascadia', 'Volvo VNL', 'Kenworth T680', 'Peterbilt 579', 'International LT']), year: int(2016, 2025), odometerKm: trailer ? undefined : int(180, 980) * 1000, tires: {}, readings: [], mount: 'hub-piloted-m22' };
      for (const p of positionsFor(config)) {
        const size = p.axle === 'trailer' ? pick(['11R24.5', '295/75R22.5']) : pick(['11R22.5', '11R22.5', '295/75R22.5']);
        const start = int(14, p.axle === 'steer' ? 20 : 26);
        const wear = (p.axle === 'steer' ? 0.9 : 0.7) + r() * 0.8; // 32nds per month
        const key = posKey(p);
        let tread = start;
        for (let w = 12; w >= 0; w -= 4) {
          const at = now - w * 7 * DAY;
          tread = Math.max(2, Math.round(start - wear * ((12 - w) * 7) / 30));
          u.readings.push({ at: iso(at), posKey: key, tread32: tread });
        }
        u.tires[key] = { size, brand: pick(['Michelin', 'Bridgestone', 'Goodyear', 'Continental', 'Retread']), tread32: tread, installedAt: iso(now - int(60, 400) * DAY), psi: int(98, 112) };
      }
      // a few worn tires to trigger alerts
      if (k === 1) { const key = Object.keys(u.tires)[0]; u.tires[key].tread32 = 3; u.readings.push({ at: iso(now - DAY), posKey: key, tread32: 3 }); }
      units.push(u);
    }
  });

  const techs: Technician[] = [
    { id: id('t'), name: 'Marc T.', phone: '(905) 555-0142', truck: 'Truck 3', color: '#2f6fd6', skills: ['road_call', 'yard_check', 'alignment'], status: 'on_job', lat: 43.66, lng: -79.58, shiftStart: '06:00', shiftEnd: '16:00' },
    { id: id('t'), name: 'Luc B.', phone: '(905) 555-0187', truck: 'Truck 1', color: '#1f9d5a', skills: ['road_call', 'yard_check'], status: 'driving', lat: 43.77, lng: -79.70, shiftStart: '07:00', shiftEnd: '17:00' },
    { id: id('t'), name: 'Dev P.', phone: '(905) 555-0119', truck: 'Truck 2', color: '#c4540f', skills: ['road_call', 'otr', 'yard_check'], status: 'available', lat: 43.48, lng: -79.83, shiftStart: '08:00', shiftEnd: '18:00' },
    { id: id('t'), name: 'Sam R.', phone: '(905) 555-0163', truck: 'Shop', color: '#7a4fd6', skills: ['retread', 'yard_check'], status: 'available', lat: 43.605, lng: -79.655, shiftStart: '07:00', shiftEnd: '15:30' },
  ];

  // Jobs: 12 weeks of history + today
  const jobs: Job[] = []; const payments: Payment[] = []; const casings: Casing[] = []; const moves: StockMove[] = [];
  let num = 1100; let inv = 1000;
  const today0 = new Date(now); today0.setHours(0, 0, 0, 0);
  const mkLines = (type: Job['type'], size: string, after: boolean): JobLine[] => {
    const L: JobLine[] = [];
    const add = (p: PriceItem, qty = 1, note = '') => L.push({ id: id('ln'), priceItemId: p.id, description: p.description + note, qty, unitPriceCents: p.kind === 'credit' ? -p.priceCents : p.priceCents, taxable: p.taxable });
    if (type === 'yard_check') { add(byCode('YC'), int(6, 14)); if (r() < 0.5) add(byCode('REP'), int(1, 2)); return L; }
    const tire = prices.find(p => p.kind === 'tire' && p.size === size) ?? byCode('ST-11225-16');
    const qty = type === 'road_call' ? 1 : int(1, 4);
    add(tire, qty); add(byCode('MNT'), qty); add(byCode('ENV'), qty);
    if (r() < 0.6) add(size === '295/75R22.5' ? byCode('CASING-295') : byCode('CASING-11'), qty);
    if (type === 'road_call') { add(byCode('RC')); add(byCode('LAB'), pick([1, 1.5, 2])); if (after) add(byCode('RC-AH')); }
    else add(byCode('LAB'), +(qty * 0.5).toFixed(1));
    return L;
  };
  for (let d = 84; d >= 0; d--) {
    const day = today0.getTime() - d * DAY;
    const dow = new Date(day).getDay();
    if (dow === 0) continue;
    const perDay = d === 0 ? 7 : (dow === 6 ? int(0, 2) : int(1, 3));
    for (let k = 0; k < perDay; k++) {
      const f = pick(fleets); const fu = units.filter(u => u.fleetId === f.id); const u = pick(fu);
      const type: Job['type'] = r() < 0.55 ? 'road_call' : (r() < 0.5 ? 'yard_check' : 'shop');
      const tech = type === 'shop' ? techs[3] : pick(techs.slice(0, 3));
      const todayState = (['review', 'review', 'approved', 'dispatched', 'dispatched', 'new', 'recorded'] as Job['status'][])[k % 7];
      const start0 = day + (int(6, 17) * 60 + pick([0, 15, 30, 45])) * 60e3;
      // today: finished work started earlier this morning, open work is scheduled later today
      const start = d > 0 ? start0 : ['review', 'approved', 'recorded'].includes(todayState) ? now - (k + 2) * 55 * 60e3 : now + (k - 1) * 45 * 60e3;
      const geo = fleetGeo[f.id];
      // road calls happen on a real highway corridor; yard and shop work at the yard
      const rc = type === 'road_call' ? onCorridor(r) : undefined;
      const lat = rc ? rc.lat : geo.lat + (r() - 0.5) * 0.02, lng = rc ? rc.lng : geo.lng + (r() - 0.5) * 0.02;
      const keys = Object.keys(u.tires); const key = pick(keys); const size = u.tires[key].size;
      const pos = positionsFor(u.config).find(p => posKey(p) === key)!;
      const po = f.poRequired ? (f.poPattern === '^WB-\\d+$' ? `WB-${int(100, 999)}` : f.poPattern === '^EB\\d{4}$' ? `EB${int(1000, 9999)}` : String(int(10000, 99999))) : '';
      const job: Job = {
        id: id('job'), number: ++num, fleetId: f.id, unitId: type === 'yard_check' ? undefined : u.id, unit: type === 'yard_check' ? '' : u.number, po,
        location: rc ? `${rc.place} · km ${int(320, 410)}` : type === 'yard_check' ? `${f.name} yard` : 'Shop bay 2',
        description: type === 'road_call' ? pick(['Steer blowout', 'Drive tire flat', 'Trailer tire shredded', 'Slow leak, low PSI', 'Sidewall damage']) : type === 'yard_check' ? `Yard check · ${fu.length} units` : pick(['Drive set replacement', 'Trailer tires, 4 positions', 'Rotation + inspection']),
        type, status: 'closed', techName: tech.name, province: 'ON', createdAt: iso(start - int(20, 120) * 60e3), photos: [], lines: [], torque: [], history: [],
        priority: type === 'road_call' ? pick(['urgent', 'high'] as const) : 'normal', scheduledAt: iso(start), durationMin: type === 'yard_check' ? 180 : type === 'road_call' ? 90 : 120, lat, lng,
      };
      const after = new Date(start).getHours() >= 17 || new Date(start).getHours() < 7;
      job.lines = mkLines(type, size, after);
      if (type !== 'yard_check') {
        const qty = job.lines[0].qty;
        const all = positionsFor(u.config); const startIdx = all.findIndex(p => posKey(p) === key);
        const tq: TorqueRecord[] = Array.from({ length: qty }, (_, i) => ({ position: all[(startIdx + i) % all.length], valueFtLb: pick([450, 450, 475, 500]), pattern: 'crisscross', techName: tech.name, recordedAt: iso(start + 50 * 60e3), retorqueDueKm: 80, retorqueConfirmedAt: d > 0 || r() < 0.4 ? iso(start + 5 * 3600e3) : undefined }));
        job.torque = tq.map(t => ({ ...t, confirmedByTech: t.recordedAt }));
        // the technician's voice note, as it would have been spoken, and what the reader took from it
        const p0 = tq[0].position; const side = p0.side === 'left' ? 'left' : 'right';
        const posWords = `${p0.axle}${p0.axleNo && p0.axle !== 'steer' ? ` ${p0.axleNo}` : ''} ${side}${p0.pos ? ` ${p0.pos}` : ''}`;
        const removed = int(2, 6); const labour = job.lines.find(l => l.description === 'Labour');
        const hrs = labour ? (labour.qty === 1.5 ? 'hour and a half' : labour.qty === 1 ? 'one hour' : labour.qty === 2 ? 'two hours' : `${labour.qty} hours`) : '';
        job.transcript = `Unit ${u.number}, ${posWords}. Came off at ${removed}/32, casing looks good. Put on a new ${size}, torqued to ${tq[0].valueFtLb}.${type === 'road_call' ? ' Road call.' : ''}${hrs ? ` About ${hrs}.` : ''}`;
        job.extracted = localExtract(job.transcript);
        for (const l of job.lines) {
          const p = prices.find(x => x.id === l.priceItemId);
          if (p?.kind === 'tire') l.evidence = `Put on a new ${size}`;
          else if (p?.code === 'RC') l.evidence = 'Road call';
          else if (p?.code === 'LAB' && hrs) l.evidence = `About ${hrs}`;
          else if (p?.kind === 'credit') l.evidence = 'casing looks good';
        }
        if (job.lines.some(l => prices.find(p => p.id === l.priceItemId)?.kind === 'credit')) {
          const st: Casing['status'] = d > 21 ? 'credited' : d > 7 ? 'at_retreader' : 'removed';
          casings.push({ id: id('cs'), size, fromJobId: job.id, fromUnit: u.number, fleetId: f.id, status: st, removedAt: iso(start), sentAt: st !== 'removed' ? iso(start + 4 * DAY) : undefined, creditedAt: st === 'credited' ? iso(start + 18 * DAY) : undefined, creditCents: st === 'credited' ? (size === '295/75R22.5' ? 3500 : 4000) : undefined, retreader: st !== 'removed' ? 'Bandag Mississauga' : undefined });
        }
        moves.push({ id: id('mv'), at: iso(start + 40 * 60e3), priceItemId: job.lines[0].priceItemId!, from: tech.truck, qty: -qty, reason: 'job', jobId: job.id });
        void pos;
      } else {
        job.readings = fu.flatMap(x => Object.entries(x.tires).map(([pk, t]) => ({ unitId: x.id, posKey: pk, tread32: t.tread32, psi: t.psi })));
      }
      job.startedAt = iso(start); job.completedAt = iso(start + (job.durationMin ?? 90) * 60e3);
      job.history = [{ at: job.createdAt, who: 'Office', what: 'created' }, { at: iso(start), who: tech.name, what: 'started' }, { at: job.completedAt, who: tech.name, what: 'voice note recorded' }];
      job.signature = d > 0 ? { name: pick(['R. Singh', 'J. Tremblay', 'M. Brown', 'K. Osei', 'D. Nguyen']), dataUrl: '', at: job.completedAt } : undefined;

      // lifecycle by age
      if (d >= 1) {
        job.status = 'sent'; job.invoiceNo = `INV-${++inv}`; job.approvedAt = iso(start + 6 * 3600e3); job.sentAt = iso(start + 7 * 3600e3);
        job.dueAt = iso(Date.parse(job.sentAt) + (f.name === 'Prairie Haul' ? 15 : 30) * DAY);
        const paidChance = d > 45 ? 0.97 : d > 30 ? 0.75 : d > 14 ? 0.45 : 0.1;
        if (r() < paidChance) {
          const lag = int(8, 40); const at = Date.parse(job.sentAt) + lag * DAY;
          if (at < now) { job.paidAt = iso(at); job.status = 'closed'; const sub = job.lines.reduce((a, l) => a + Math.round(l.qty * l.unitPriceCents), 0); payments.push({ id: id('pay'), jobId: job.id, at: job.paidAt, amountCents: sub + Math.round(sub * 0.13), method: pick(['eft', 'eft', 'cheque', 'card'] as const), ref: `EFT${int(100000, 999999)}` }); }
        }
        job.history.push({ at: job.approvedAt, who: 'Owner', what: `approved ${job.invoiceNo}` }, { at: job.sentAt, who: 'Owner', what: 'sent to fleet' });
        if (job.paidAt) job.history.push({ at: job.paidAt, who: 'Office', what: 'payment recorded' });
      } else {
        // today: a realistic mix
        const states: Job['status'][] = ['review', 'review', 'approved', 'dispatched', 'dispatched', 'new', 'recorded'];
        job.status = states[k % states.length];
        job.completedAt = ['review', 'approved', 'recorded'].includes(job.status) ? job.completedAt : undefined;
        if (job.status === 'approved') { job.invoiceNo = `INV-${++inv}`; job.approvedAt = iso(now - 20 * 60e3); }
        if (job.status === 'new') { job.techName = undefined; job.lines = []; job.torque = []; job.scheduledAt = undefined; }
        if (job.status === 'dispatched' || job.status === 'new') { job.lines = []; job.torque = []; job.startedAt = undefined; job.transcript = undefined; job.extracted = undefined; job.readings = undefined; }
        if (job.status !== 'review' && job.status !== 'approved') job.completedAt = job.status === 'recorded' ? undefined : job.completedAt;
        job.createdAt = iso(Math.min(Date.parse(job.createdAt), now - (k + 1) * 9 * 60e3));
        job.history = [{ at: job.createdAt, who: 'Office', what: 'created' }, ...job.history.slice(1)].filter(h => Date.parse(h.at) <= now);
        if (job.status === 'dispatched') job.history.push({ at: iso(Math.min(now, Date.parse(job.createdAt) + 4 * 60e3)), who: 'Office', what: `dispatched to ${job.techName}` });
        if (job.status === 'review' && k === 0) { job.po = ''; }
        job.signature = undefined;
      }
      jobs.push(job);
    }
  }
  company.nextInvoiceNo = inv + 1;

  // Stock: shop + trucks
  const stock: StockLevel[] = [];
  const tires = prices.filter(p => p.kind === 'tire');
  for (const p of tires) {
    stock.push({ priceItemId: p.id, location: 'Shop', qty: int(2, 18), min: 6 });
    for (const t of techs.slice(0, 3)) stock.push({ priceItemId: p.id, location: t.truck, qty: p.size === '445/50R22.5' ? 0 : int(0, 3), min: p.size === '11R22.5' || p.size === '295/75R22.5' ? 2 : 0 });
  }
  stock[0].qty = 3; // low shop stock to trigger reorder

  const requests: Request[] = [
    { id: id('rq'), channel: 'sms', from: 'Northline dispatch', fleetId: fleets[0].id, text: '4521 steer blew out on the 401 eastbound near km 362. Driver is on the shoulder. PO to follow.', receivedAt: iso(now - 12 * 60e3), status: 'new', guess: { unit: '4521', location: 'Hwy 401 EB · km 362', type: 'road_call' } },
    { id: id('rq'), channel: 'whatsapp', from: 'Prairie Haul · Amir', fleetId: fleets[1].id, text: 'Can you do the yard Thursday morning? 12 units, usual check. Two trailers might need tires.', receivedAt: iso(now - 55 * 60e3), status: 'new', guess: { location: 'Prairie Haul yard', type: 'yard_check' } },
    { id: id('rq'), channel: 'email', from: 'invoices@westbound.example', fleetId: fleets[2].id, text: 'PO WB-505 for the drives on unit 77. Please book this week.', receivedAt: iso(now - 3 * 3600e3), status: 'new', guess: { unit: '77', po: 'WB-505', type: 'shop' } },
    { id: id('rq'), channel: 'voicemail', from: '(416) 555-0133', fleetId: fleets[3].id, text: 'Hi, Lakeshore here, trailer 2 on unit 118 is losing air, we are at the Mississauga terminal, call back please.', receivedAt: iso(now - 4 * 3600e3), status: 'new', guess: { unit: '118', type: 'road_call' } },
    { id: id('rq'), channel: 'phone', from: 'Escarpment Bulk · Dana', fleetId: fleets[5].id, text: 'Quote for 8 drive tires on two tractors, EB2231.', receivedAt: iso(now - 26 * 3600e3), status: 'converted' },
  ];

  // Quotes: one waiting on each of two fleets, one approved, one declined, one draft
  const ql = (code: string, qty: number) => { const p = byCode(code); return { id: id('ln'), priceItemId: p.id, description: p.description, qty, unitPriceCents: p.kind === 'credit' ? -p.priceCents : p.priceCents, taxable: p.taxable }; };
  const uOf = (fi: number, k = 0) => units.filter(u => u.fleetId === fleets[fi].id)[k];
  const quotes: Quote[] = [
    { id: id('q'), number: 501, fleetId: fleets[0].id, unitId: uOf(0, 1)?.id, unit: uOf(0, 1)?.number, title: 'Replace 4 drive tires below 5/32 (found on yard check)', type: 'shop', province: 'ON', status: 'sent', createdAt: iso(now - 26 * 3600e3), sentAt: iso(now - 25 * 3600e3), validDays: 30, lines: [ql('DR-11225-16', 4), ql('LAB', 2), ql('ENV', 4), ql('CASING-11', 4)] },
    { id: id('q'), number: 502, fleetId: fleets[2].id, unitId: uOf(2, 0)?.id, unit: uOf(2, 0)?.number, po: 'WB-511', title: 'Steer pair, unit due for replacement', type: 'shop', province: 'ON', status: 'sent', createdAt: iso(now - 5 * 3600e3), sentAt: iso(now - 4 * 3600e3), validDays: 30, lines: [ql('ST-11225-16', 2), ql('LAB', 1), ql('ENV', 2)] },
    { id: id('q'), number: 499, fleetId: fleets[5].id, title: '8 drive tires on two tractors (EB2231)', po: 'EB2231', type: 'shop', province: 'ON', status: 'approved', createdAt: iso(now - 3 * DAY), sentAt: iso(now - 3 * DAY), decidedAt: iso(now - 2 * DAY), decidedBy: 'Escarpment Bulk (portal)', validDays: 30, lines: [ql('DR-29575-16', 8), ql('LAB', 4), ql('ENV', 8)] },
    { id: id('q'), number: 498, fleetId: fleets[1].id, title: 'Retread program, 12 trailer positions', type: 'yard_check', province: 'ON', status: 'declined', createdAt: iso(now - 9 * DAY), sentAt: iso(now - 9 * DAY), decidedAt: iso(now - 7 * DAY), decidedBy: 'Prairie Haul (portal)', decisionNote: 'Budget next quarter', validDays: 30, lines: [ql('TR-29575-RT', 12), ql('LAB', 3)] },
    { id: id('q'), number: 503, fleetId: fleets[3].id, title: 'Wide-base conversion, 2 tractors', type: 'shop', province: 'ON', status: 'draft', createdAt: iso(now - 2 * 3600e3), validDays: 30, lines: [ql('WB-44545-20', 8), ql('LAB', 6)] },
  ];
  const base = { company, fleets, prices, jobs: jobs.reverse(), units, techs, stock, moves, casings, requests, payments, rules: DEFAULT_RULES, quotes };
  return { ...base, ...extendDemo(base as Dataset, fleetGeo, now) };
}
