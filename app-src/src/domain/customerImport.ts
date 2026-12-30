// Bring customers and their units over from another system (spreadsheet / QuickBooks / Fullbay export, saved as CSV).
// One file: each row is a unit with its fleet's name; rows with no unit number just create/update the fleet.
// Headers are matched loosely in EN/FR; existing fleets (same name) and units (same fleet + number) are updated, not duplicated.
import type { Fleet } from './types';
import type { AxleConfig, Unit } from './fleet';
import { uid } from './lines';
import { splitCsvLine } from './catalog';

export interface ImportPlan { newFleets: Fleet[]; updatedFleets: Fleet[]; newUnits: Unit[]; updatedUnits: Unit[]; errors: string[] }

const key = (s?: string) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const COLS: Record<string, RegExp> = {
  fleet: /^(fleet|customer|client|company|flotte|compagnie|entreprise|customer name|nom du client)$/,
  email: /e-?mail|courriel|ap/, phone: /phone|t[ée]l/, contact: /contact/, terms: /terms|net|modalit/, po: /^po|bc|purchase order/,
  unit: /^(unit|unit #|unit no|unit number|truck|trailer|asset|unit[ée]|n[o°] d.unit[ée]|equipment)$/, kind: /type|kind|genre/,
  make: /make|marque/, year: /year|ann[ée]e/, vin: /vin|niv/, plate: /plate|plaque|licen[cs]e/, odo: /odo|km|mileage|kilom/,
};

export function kindAndConfig(raw?: string): { kind: Unit['kind']; config: AxleConfig } {
  const t = key(raw);
  if (/trail|remorq|reefer|dry van|flatbed|tanker|citerne/.test(t)) return { kind: 'trailer', config: /spread/.test(t) ? 'trailer_spread' : 'trailer_tandem' };
  if (/straight|porteur|cube|box/.test(t)) return { kind: 'straight', config: 'straight_truck' };
  return { kind: 'tractor', config: /4x2|single/.test(t) ? 'tractor_4x2' : 'tractor_6x4' };
}

export function planCustomerImport(text: string, fleets: Fleet[], units: Unit[]): ImportPlan {
  const plan: ImportPlan = { newFleets: [], updatedFleets: [], newUnits: [], updatedUnits: [], errors: [] };
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) { plan.errors.push('The file needs a header row and at least one row.'); return plan; }
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const head = splitCsvLine(lines[0], sep).map(key);
  const at: Record<string, number> = {};
  for (const [k, re] of Object.entries(COLS)) at[k] = head.findIndex((h, i) => re.test(h) && !Object.values(at).includes(i));
  if (at.fleet < 0) { plan.errors.push('No customer/fleet column found. Name one column "Fleet" or "Customer".'); return plan; }
  const byName = new Map(fleets.map(f => [key(f.name), f]));
  const touched = new Map<string, Fleet>();
  const unitKey = (fleetId: string, n: string) => `${fleetId}|${key(n)}`;
  const byUnit = new Map(units.map(u => [unitKey(u.fleetId, u.number), u]));
  const seenUnits = new Set<string>();
  lines.slice(1).forEach((l, i) => {
    const c = splitCsvLine(l, sep); const get = (k: string) => (at[k] >= 0 ? c[at[k]]?.trim() || undefined : undefined);
    const name = get('fleet');
    if (!name || name.length > 200) { plan.errors.push(`Row ${i + 2}: no customer name`); return; }
    let f = touched.get(key(name)) ?? byName.get(key(name));
    const isNew = !f;
    const terms = get('terms')?.match(/\d+/)?.[0];
    const email = get('email'); const validEmail = email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : undefined;
    const po = get('po');
    f = { ...(f ?? { id: uid('f'), name: name.trim(), poRequired: false }),
      ...(validEmail ? { apEmail: validEmail } : {}), ...(get('phone') ? { phone: get('phone') } : {}), ...(get('contact') ? { contact: get('contact') } : {}),
      ...(terms && +terms <= 365 ? { termsDays: +terms } : {}), ...(po ? { poRequired: /^(y|yes|oui|o|true|1|required|obligatoire)/i.test(po) } : {}) };
    touched.set(key(name), f);
    if (isNew && !plan.newFleets.some(x => x.id === f!.id)) plan.newFleets.push(f);
    const num = get('unit');
    if (!num) return;
    if (num.length > 40) { plan.errors.push(`Row ${i + 2}: unit number too long`); return; }
    const uk = unitKey(f.id, num);
    if (seenUnits.has(uk)) { plan.errors.push(`Row ${i + 2}: unit ${num} listed twice for ${name}`); return; }
    seenUnits.add(uk);
    const year = Number(get('year')); const odo = Number((get('odo') ?? '').replace(/[^\d.]/g, ''));
    const vin = get('vin')?.toUpperCase().replace(/\s/g, '');
    if (vin && !/^[A-HJ-NPR-Z0-9]{11,17}$/.test(vin)) plan.errors.push(`Row ${i + 2}: VIN "${vin}" is not valid, left blank`);
    const kc = get('kind') ? kindAndConfig(get('kind')) : undefined;
    const old = byUnit.get(uk);
    const u: Unit = { ...(old ?? { id: uid('u'), fleetId: f.id, number: num.trim(), ...kindAndConfig(get('kind')), tires: {}, readings: [] }), ...(old && kc ? kc : {}),
      ...(get('make') ? { make: get('make') } : {}), ...(year >= 1980 && year <= 2100 ? { year } : {}), ...(vin && /^[A-HJ-NPR-Z0-9]{11,17}$/.test(vin) ? { vin } : {}),
      ...(get('plate') ? { plate: get('plate') } : {}), ...(odo > 0 && odo < 1e7 ? { odometerKm: Math.round(odo) } : {}) };
    (old ? plan.updatedUnits : plan.newUnits).push(u);
  });
  plan.updatedFleets = [...touched.values()].filter(f => !plan.newFleets.includes(f));
  plan.newFleets = plan.newFleets.map(f => touched.get(key(f.name)) ?? f);
  return plan;
}

export const CUSTOMER_TEMPLATE = 'Fleet,AP email,Phone,Contact,Terms,PO required,Unit,Type,Make,Year,VIN,Plate,Odometer km\nNorthline Freight,ap@northline.example,403-555-0101,Dana,Net 30,yes,T-101,Tractor,Freightliner,2021,1FUJGLDR5MLM12345,AB 12345,412000\nNorthline Freight,,,,,,TR-55,Dry van trailer,Great Dane,2019,,,\n';
