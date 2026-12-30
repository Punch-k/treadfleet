import { describe, expect, it } from 'vitest';
import { cell, invoiceRegisterCsv, paymentsCsv, qboInvoicesCsv, qboTaxCode } from './accounting';
import type { Company, Fleet, Job, PriceItem } from './types';

const company = { name: 'Shop', province: 'ON' } as unknown as Company;
const fleets: Fleet[] = [{ id: 'f1', name: 'Northline, Inc.', poRequired: false, termsDays: 45, apEmail: 'ap@n.example' }];
const prices = [{ id: 'p1', kind: 'tire', code: 'TIRE-11R', description: '11R22.5', priceCents: 50000, taxable: true, aliases: [], unit: 'each' }] as unknown as PriceItem[];
const job = (id: string, prov: Job['province'], sent: string, extra: Partial<Job> = {}): Job => ({ id, number: 1, fleetId: 'f1', type: 'shop', status: 'sent', province: prov, createdAt: sent, photos: [], torque: [], history: [],
  lines: [{ id: 'a', priceItemId: 'p1', description: '11R22.5 · steer left', qty: 2, unitPriceCents: 50000, taxable: true }, { id: 'b', description: 'Disposal', qty: 2, unitPriceCents: 650, taxable: false }],
  invoiceNo: `INV-${id}`, sentAt: sent, dueAt: '2026-12-31T12:00:00Z', unit: '101', po: '=cmd', ...extra } as Job);

describe('accounting exports', () => {
  it('maps provinces to QuickBooks Canada tax codes', () => {
    expect(qboTaxCode('ON')).toBe('HST ON'); expect(qboTaxCode('QC')).toBe('GST/QST QC'); expect(qboTaxCode('BC')).toBe('GST/PST BC'); expect(qboTaxCode('AB')).toBe('GST'); expect(qboTaxCode('NS')).toBe('HST NS');
  });
  it('escapes commas and quotes, and neutralises spreadsheet formulas', () => {
    expect(cell('a,b')).toBe('"a,b"'); expect(cell('say "hi"')).toBe('"say ""hi"""'); expect(cell('=SUM(A1)')).toBe("'=SUM(A1)"); expect(cell('-12.50')).toBe('-12.50'); expect(cell('@x')).toBe("'@x");
  });
  const x = { company, fleets, prices, from: new Date('2026-11-01T00:00:00'), to: new Date('2026-12-01T00:00:00'),
    jobs: [job('1', 'ON', '2026-11-10T15:00:00Z'), job('2', 'QC', '2026-11-20T15:00:00Z'), job('3', 'ON', '2026-10-10T15:00:00Z'), job('4', 'ON', '2026-11-11T15:00:00Z', { invoiceNo: undefined })],
    payments: [{ id: 'p', jobId: '1', at: '2026-11-15T15:00:00Z', amountCents: 100000, method: 'eft' as const, ref: 'EFT9' }] };
  it('QuickBooks CSV has one row per line, only invoices in the period, tax code per line', () => {
    const rows = qboInvoicesCsv(x).trim().split('\r\n');
    expect(rows).toHaveLength(1 + 4);
    expect(rows[1]).toBe('INV-1,"Northline, Inc.",2026-11-10,2026-12-31,Net 45,,Unit 101 · PO =cmd,TIRE-11R,11R22.5 · steer left,2,500.00,1000.00,HST ON,CAD');
    expect(rows[2]).toContain(',Service,Disposal,2,6.50,13.00,Exempt,CAD');
    expect(rows[3]).toContain('GST/QST QC');
  });
  it('register splits federal and provincial tax and shows balance', () => {
    const rows = invoiceRegisterCsv(x).trim().split('\r\n');
    expect(rows[1].split(',').slice(-7)).toEqual(['1013.00', '130.00', '0.00', '1143.00', '1000.00', '143.00', 'sent']);   // ON 13% HST on 1000
    expect(rows[2].split(',').slice(-7)).toEqual(['1013.00', '50.00', '99.75', '1162.75', '0.00', '1162.75', 'sent']);   // QC GST 5% + QST 9.975%
    expect(rows[1]).toContain("'=cmd");
  });
  it('payments CSV lists payments in the period', () => {
    expect(paymentsCsv(x).trim().split('\r\n')[1]).toBe('2026-11-15,INV-1,"Northline, Inc.",1000.00,eft,EFT9');
  });
});
