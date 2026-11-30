// Fleet assets, wheel positions, stock, casings, intake, team. Shared by every module.
import type { Axle, Side, Pos, WheelPosition } from './types';
import type { MountSystem } from './specs';

export type AxleConfig = 'tractor_6x4' | 'tractor_4x2' | 'straight_truck' | 'trailer_tandem' | 'trailer_spread';

export interface AxleSpec { axle: Axle; no: number; dual: boolean }
export const AXLES: Record<AxleConfig, AxleSpec[]> = {
  tractor_6x4: [{ axle: 'steer', no: 1, dual: false }, { axle: 'drive', no: 1, dual: true }, { axle: 'drive', no: 2, dual: true }],
  tractor_4x2: [{ axle: 'steer', no: 1, dual: false }, { axle: 'drive', no: 1, dual: true }],
  straight_truck: [{ axle: 'steer', no: 1, dual: false }, { axle: 'drive', no: 1, dual: true }],
  trailer_tandem: [{ axle: 'trailer', no: 1, dual: true }, { axle: 'trailer', no: 2, dual: true }],
  trailer_spread: [{ axle: 'trailer', no: 1, dual: true }, { axle: 'trailer', no: 2, dual: true }],
};

/** Stable key for a wheel position, e.g. "steer1-L", "drive2-R-in". */
export const posKey = (p: WheelPosition) => `${p.axle}${p.axleNo ?? 1}-${p.side === 'left' ? 'L' : 'R'}${p.pos ? (p.pos === 'inner' ? '-in' : '-out') : ''}`;

export function positionsFor(cfg: AxleConfig): WheelPosition[] {
  const out: WheelPosition[] = [];
  for (const a of AXLES[cfg]) {
    for (const side of ['left', 'right'] as Side[]) {
      if (!a.dual) out.push({ axle: a.axle, axleNo: a.no, side });
      else for (const pos of (side === 'left' ? ['outer', 'inner'] : ['inner', 'outer']) as Pos[]) out.push({ axle: a.axle, axleNo: a.no, side, pos });
    }
  }
  return out;
}

export interface TireState { size: string; brand?: string; tread32: number; installedAt: string; psi?: number }
export interface TreadReading { at: string; posKey: string; tread32: number; jobId?: string }

export interface Unit {
  id: string; fleetId: string; number: string;
  kind: 'tractor' | 'trailer' | 'straight';
  config: AxleConfig;
  make?: string; year?: number; plate?: string; odometerKm?: number;
  /** wheel mounting system, used for the exact torque spec check */
  mount?: MountSystem;
  /** last known position (from telematics or the driver app) */
  pos?: UnitPos;
  /** asset lifecycle */
  vin?: string; regExpires?: string; acquiredAt?: string; purchaseCents?: number; warrantyUntil?: string; disposeAt?: string;
  engineHours?: number; driverId?: string;
  docs?: Array<{ id: string; name: string; kind: 'registration' | 'insurance' | 'manual' | 'warranty' | 'inspection' | 'other'; addedAt: string; dataUrl?: string }>;
  tires: Record<string, TireState>;
  readings: TreadReading[];
}

export type UnitStatus = 'moving' | 'idle' | 'stopped' | 'down';
export interface UnitPos { lat: number; lng: number; heading: number; speedKmh: number; status: UnitStatus; at: string; place?: string }

/** Preventive maintenance: due by km, engine hours or days, whichever comes first. */
export interface PmSchedule { id: string; unitId: string; task: string; everyKm?: number; everyHours?: number; everyDays?: number; lastKm?: number; lastHours?: number; lastAt?: string }
/** Driver vehicle inspection report: failed items become work orders. */
export interface Dvir { id: string; unitId: string; fleetId: string; driver: string; at: string; odometerKm?: number; items: Array<{ item: string; ok: boolean; note?: string }>; jobId?: string; status: 'open' | 'converted' | 'no_defects' }
export interface Driver { id: string; fleetId: string; name: string; phone?: string; licenceClass?: string; licenceExpires?: string; score: number; events: Array<{ at: string; kind: 'hard_brake' | 'speeding' | 'idling' | 'harsh_corner'; unitId?: string }>; incidents: Array<{ id: string; at: string; unitId?: string; summary: string; claimStatus: 'open' | 'filed' | 'closed'; costCents?: number }> }
export interface FuelEntry { id: string; fleetId: string; unitId: string; at: string; litres: number; cents: number; odometerKm: number; vendor: string; card?: string; flag?: string }
export interface Vendor { id: string; name: string; email?: string; phone?: string; leadDays: number; prices: Record<string, number> /* priceItemId -> cost cents */ }
export interface PurchaseOrder { id: string; number: number; vendorId: string; status: 'draft' | 'sent' | 'received'; createdAt: string; auto?: boolean; lines: Array<{ priceItemId: string; qty: number; costCents: number; location: string }> }
export interface Geofence { id: string; name: string; lat: number; lng: number; radiusKm: number; fleetId?: string; kind: 'yard' | 'customer' | 'restricted' }
export interface TimeEntry { id: string; jobId: string; techName: string; task: string; start: string; end?: string }
export interface Bay { id: string; name: string }

export interface Technician {
  id: string; name: string; phone: string; truck: string; color: string;
  skills: Array<'road_call' | 'yard_check' | 'otr' | 'retread' | 'alignment'>;
  status: 'available' | 'on_job' | 'driving' | 'off';
  lat: number; lng: number;
  shiftStart: string; shiftEnd: string; // "07:00"
}

export type StockLocation = string; // 'shop' or a technician truck name like 'Truck 3'
export interface StockLevel { priceItemId: string; location: StockLocation; qty: number; min: number }
export interface StockMove { id: string; at: string; priceItemId: string; from?: StockLocation; to?: StockLocation; qty: number; reason: 'job' | 'transfer' | 'received' | 'count'; jobId?: string }

export interface Casing {
  id: string; size: string; fromJobId?: string; fromUnit?: string; fleetId?: string;
  status: 'removed' | 'at_retreader' | 'credited' | 'scrapped';
  removedAt: string; sentAt?: string; creditedAt?: string; creditCents?: number; retreader?: string;
}

export interface Quote {
  id: string; number: number; fleetId?: string; unitId?: string; unit?: string; po?: string;
  title: string; type?: 'road_call' | 'yard_check' | 'shop'; province: import('./tax').Province;
  lines: import('./types').JobLine[];
  status: 'draft' | 'sent' | 'approved' | 'declined';
  createdAt: string; sentAt?: string; decidedAt?: string; decidedBy?: string; decisionNote?: string; validDays?: number;
  jobId?: string; /** job this quote came from (a defect found on a job) */ fromJobId?: string;
}

export interface Request {
  id: string; channel: 'sms' | 'email' | 'whatsapp' | 'voicemail' | 'phone' | 'portal';
  from: string; fleetId?: string; text: string; receivedAt: string;
  status: 'new' | 'converted' | 'dismissed'; jobId?: string;
  guess?: { unit?: string; po?: string; location?: string; type?: 'road_call' | 'yard_check' | 'shop' };
}

export interface Payment { id: string; jobId: string; at: string; amountCents: number; method: 'eft' | 'cheque' | 'card' | 'other'; ref?: string }

export interface Rule { id: 'low_tread' | 'torque_range' | 'po_missing' | 'retorque_overdue' | 'invoice_overdue' | 'low_stock'; on: boolean; threshold?: number }

export const DEFAULT_RULES: Rule[] = [
  { id: 'low_tread', on: true, threshold: 4 },
  { id: 'torque_range', on: true },
  { id: 'po_missing', on: true },
  { id: 'retorque_overdue', on: true, threshold: 24 },
  { id: 'invoice_overdue', on: true, threshold: 30 },
  { id: 'low_stock', on: true },
];

/** Linear wear rate from readings (32nds per 30 days) and the date the tire reaches the limit. */
export function wearForecast(readings: TreadReading[], limit32 = 4, now = Date.now()): { ratePer30d?: number; dueDate?: string; current?: number } {
  const r = [...readings].sort((a, b) => a.at.localeCompare(b.at));
  if (!r.length) return {};
  const last = r[r.length - 1];
  if (r.length < 2) return { current: last.tread32 };
  const first = r[0];
  const days = (Date.parse(last.at) - Date.parse(first.at)) / 864e5;
  const drop = first.tread32 - last.tread32;
  if (days < 7 || drop <= 0) return { current: last.tread32 };
  const perDay = drop / days;
  const daysLeft = (last.tread32 - limit32) / perDay;
  const due = new Date(Math.max(now, Date.parse(last.at) + daysLeft * 864e5));
  return { current: last.tread32, ratePer30d: +(perDay * 30).toFixed(2), dueDate: due.toISOString().slice(0, 10) };
}

/** Straight-line distance in km. */
export function km(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371, dLat = (bLat - aLat) * Math.PI / 180, dLng = (bLng - aLng) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
