// Checks every row before it is sent to the server, mirroring the database's own rules, so a bad value gets a
// plain-language message (and never leaves the phone) instead of a raw database error.
import { z } from 'zod';

const name = (max: number) => z.string().trim().min(1).max(max);
const cents = z.number().int().min(0).max(2_000_000_000);
const optCents = cents.nullish();
const km = z.number().int().min(0).max(10_000_000).nullish();
const email = z.string().max(254).regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/).nullish().or(z.literal(''));

const SCHEMAS: Record<string, z.ZodType> = {
  fleets: z.looseObject({ name: name(200), ap_email: email, terms_days: z.number().int().min(0).max(365).nullish() }),
  price_items: z.looseObject({ description: name(300), price_cents: cents }),
  units: z.looseObject({ number: name(40), vin: z.string().regex(/^[A-HJ-NPR-Z0-9]{11,17}$/).nullish(), odometer_km: km, engine_hours: km, purchase_cents: optCents,
    lat: z.number().min(-90).max(90).nullish(), lng: z.number().min(-180).max(180).nullish() }),
  technicians: z.looseObject({ name: name(120) }),
  drivers: z.looseObject({ name: name(120) }),
  vendors: z.looseObject({ name: name(200), email }),
  vendor_prices: z.looseObject({ cost_cents: cents }),
  po_lines: z.looseObject({ cost_cents: cents, location: name(60) }),
  fuel_entries: z.looseObject({ cents, odometer_km: z.number().int().min(0).max(10_000_000) }),
  payments: z.looseObject({ amount_cents: z.number().int().min(1).max(2_000_000_000) }),
  job_lines: z.looseObject({ qty: z.number().min(0).max(100_000).optional(), unit_price_cents: z.number().int().min(-2_000_000_000).max(2_000_000_000).nullish() }),
  quote_lines: z.looseObject({ qty: z.number().min(0).max(100_000).optional(), unit_price_cents: z.number().int().min(-2_000_000_000).max(2_000_000_000).nullish() }),
  jobs: z.looseObject({ lat: z.number().min(-90).max(90).nullish(), lng: z.number().min(-180).max(180).nullish(), pay_url: z.string().startsWith('https://').nullish() }),
};

const LABEL: Record<string, [string, string]> = {
  fleets: ['Fleet', 'Flotte'], price_items: ['Price list item', 'Article de prix'], units: ['Unit', 'Unité'], technicians: ['Technician', 'Technicien'],
  drivers: ['Driver', 'Chauffeur'], vendors: ['Supplier', 'Fournisseur'], vendor_prices: ['Supplier price', 'Prix fournisseur'], po_lines: ['Purchase order line', 'Ligne de BC'],
  fuel_entries: ['Fuel entry', 'Plein'], payments: ['Payment', 'Paiement'], job_lines: ['Invoice line', 'Ligne de facture'], quote_lines: ['Quote line', 'Ligne de soumission'], jobs: ['Job', 'Travail'],
};
const FIELD: Record<string, [string, string]> = {
  name: ['name', 'nom'], description: ['description', 'description'], number: ['number', 'numéro'], vin: ['VIN', 'NIV'], ap_email: ['email', 'courriel'], email: ['email', 'courriel'],
  price_cents: ['price', 'prix'], cost_cents: ['cost', 'coût'], amount_cents: ['amount', 'montant'], odometer_km: ['odometer', 'odomètre'], location: ['location', 'emplacement'], terms_days: ['payment terms', 'modalités'],
};

export class ValidationError extends Error {}

/** Throws a ValidationError naming the first bad field, e.g. "Unit T-9: the VIN is not valid." */
export function validateRows(table: string, rows: Array<Record<string, unknown>>, lang: 'en' | 'fr' = 'en') {
  const schema = SCHEMAS[table]; if (!schema) return;
  const fr = lang === 'fr' ? 1 : 0;
  for (const r of rows) {
    const res = schema.safeParse(r); if (res.success) continue;
    const issue = res.error.issues[0]; const f = String(issue.path[0] ?? '');
    const what = LABEL[table]?.[fr] ?? table; const id = (r.name ?? r.number ?? r.description ?? '') as string;
    const field = FIELD[f]?.[fr] ?? f;
    const empty = issue.code === 'too_small' && typeof r[f] === 'string';
    throw new ValidationError(fr
      ? `${what}${id ? ` « ${id} »` : ''} : ${empty ? `le champ ${field} est obligatoire` : `la valeur « ${field} » n’est pas valide`}.`
      : `${what}${id ? ` "${id}"` : ''}: ${empty ? `${field} is required` : `the ${field} is not valid`}.`);
  }
}
