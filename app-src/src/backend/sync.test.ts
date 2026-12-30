/* eslint-disable @typescript-eslint/no-explicit-any -- fake Supabase client for tests */
// Sync layer against a fake Supabase client: checks what the app sends, not what the database does
// (the database rules have their own suites in supabase/tests).
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Call = { table?: string; op: string; payload?: unknown; filters: Array<[string, string, unknown]>; fn?: string; args?: unknown };
const h = vi.hoisted(() => {
  (globalThis as any).window = globalThis;   // store.ts schedules saves with window.setTimeout
  (globalThis as any).addEventListener ??= () => undefined;
  return {
    calls: [] as Call[],
    failNext: null as null | { table: string; message: string },
    company: { id: 'c1', name: 'Lakeside Tire', province: 'ON', invoice_prefix: 'LT-', next_invoice_no: 101, default_lang: 'en', retorque_km: 80, tech_sends_invoice: true },
  };
});

vi.mock('./supabase', () => {
  function builder(table: string) {
    const c: Call = { table, op: 'select', filters: [] };
    const b: any = {
      select: () => b, limit: () => b, single: () => { c.op = 'single'; return b; },
      eq: (k: string, v: unknown) => { c.filters.push(['eq', k, v]); return b; },
      in: (k: string, v: unknown) => { c.filters.push(['in', k, v]); return b; },
      upsert: (p: unknown) => { c.op = 'upsert'; c.payload = p; return b; },
      insert: (p: unknown) => { c.op = 'insert'; c.payload = p; return b; },
      update: (p: unknown) => { c.op = 'update'; c.payload = p; return b; },
      delete: () => { c.op = 'delete'; return b; },
      then: (res: (v: unknown) => void) => {
        h.calls.push(c);
        if (h.failNext && h.failNext.table === table && c.op !== 'select' && c.op !== 'single') { const m = h.failNext.message; h.failNext = null; return res({ data: null, error: { message: m } }); }
        if (c.op === 'single') return res({ data: h.company, error: null });
        return res({ data: [], error: null });
      },
    };
    return b;
  }
  const client = {
    from: builder,
    rpc: (fn: string, args: unknown) => { h.calls.push({ op: 'rpc', fn, args, filters: [] }); return Promise.resolve({ data: 'LT-101', error: null }); },
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), signOut: async () => ({}) },
    functions: { invoke: (fn: string, o: { body: unknown }) => { h.calls.push({ op: 'fn', fn, args: o.body, filters: [] }); return Promise.resolve({ data: { invoice_no: 'LT-101' }, error: null }); } },
    channel: () => { const c: any = { on: () => c, subscribe: () => c, unsubscribe: async () => 'ok' }; return c; },
  };
  return { HOSTED: true, sb: () => client };
});

const { start, stop, _flush, getSyncStatus } = await import('./sync');
const { actions, get } = await import('../store');

const writes = (table: string, op?: string) => h.calls.filter(c => c.table === table && c.op !== 'select' && c.op !== 'single' && (!op || c.op === op));
const rpcs = (fn?: string) => h.calls.filter(c => c.op === 'rpc' && (!fn || c.fn === fn));
const settle = async () => { await new Promise(r => setTimeout(r, 0)); await _flush(); };

async function startAs(role: 'owner' | 'tech' | 'fleet') {
  stop(); h.calls.length = 0; h.failNext = null;
  await start({ companyId: 'c1', role, userId: 'u1', fleetId: role === 'fleet' ? 'f1' : undefined });
  h.calls.length = 0;
}

describe('hosted sync', () => {
  beforeEach(() => startAs('owner'));

  it('loads the company and the role from the membership', () => {
    expect(get().company?.name).toBe('Lakeside Tire');
    expect(get().role).toBe('owner');
  });

  it('a new job is saved once, stamped with the signed-in company (never a client-chosen one)', async () => {
    const id = actions.createJob({ unit: '101', description: 'flat steer' });
    await settle();
    const up = writes('jobs', 'upsert');
    expect(up).toHaveLength(1);
    const row = (up[0].payload as any[])[0];
    expect(row.id).toBe(id);
    expect(row.company_id).toBe('c1');
    // an unchanged store sends nothing more
    h.calls.length = 0; actions.setLang('fr'); await settle();
    expect(writes('jobs')).toHaveLength(0);
  });

  it('approval goes through approve_job; the app never writes status=approved or the invoice counter', async () => {
    const id = actions.createJob({ unit: '101' });
    await settle(); h.calls.length = 0;
    actions.approve(id);
    await settle();
    expect(rpcs('approve_job')).toHaveLength(1);
    expect((rpcs('approve_job')[0].args as any).p_job).toBe(id);
    for (const c of writes('jobs')) for (const r of c.payload as any[]) expect(r.status).toBeUndefined();
    for (const c of writes('companies')) expect((c.payload as any).next_invoice_no).toBeUndefined();
  });

  it('sending an invoice goes through the send-invoice function (PDF, pay link, email), never a status write', async () => {
    const id = actions.createJob({ unit: '101' });
    await settle(); h.calls.length = 0;   // (the fake server returns no rows on reload, so approve+reload would drop the job)
    actions.markSent(id);
    await settle();
    const fns = h.calls.filter(c => c.op === 'fn' && c.fn === 'send-invoice');
    expect(fns).toHaveLength(1);
    expect((fns[0].args as any).job_id).toBe(id);
    expect(rpcs('send_invoice')).toHaveLength(0);
    for (const c of writes('jobs')) for (const r of c.payload as any[]) expect(r.status).toBeUndefined();
  });

  it('only the last 4 digits of a fuel card are sent', async () => {
    actions.addFuel({ fleetId: 'f1', unitId: 'u101', at: new Date().toISOString(), litres: 300, cents: 45000, odometerKm: 1000, vendor: 'Petro', card: '4111 1111 1111 1234' });
    await settle();
    const row = (writes('fuel_entries', 'upsert')[0].payload as any[])[0];
    expect(row.card_last4).toBe('1234');
    expect(JSON.stringify(row)).not.toContain('4111');
  });

  it('when the server refuses a save, the screen goes back to what the server has and says so', async () => {
    h.failNext = { table: 'jobs', message: 'new row violates row-level security policy' };
    actions.createJob({ unit: '999' });
    expect(get().jobs.some(j => j.unit === '999')).toBe(true);
    await settle();
    expect(getSyncStatus().state).toBe('error');
    expect(getSyncStatus().message).toContain('row-level security');
    expect(get().jobs.some(j => j.unit === '999')).toBe(false);   // fake server has no jobs
  });

  it('with no signal, a change stays on the phone (not reloaded away) and is sent with the next save', async () => {
    h.failNext = { table: 'jobs', message: 'TypeError: Failed to fetch' };
    const id = actions.createJob({ unit: '777' });
    await settle();
    expect(getSyncStatus().state).toBe('offline');
    expect(get().jobs.some(j => j.id === id)).toBe(true);          // still on screen
    expect(h.calls.some(c => c.op === 'select' && c.table === 'jobs')).toBe(false);   // no reload wiped it
    h.calls.length = 0;
    actions.createJob({ unit: '778' });                             // signal back: next save carries both
    await settle();
    const sent = writes('jobs', 'upsert').flatMap(c => c.payload as any[]).map(r => r.unit);
    expect(sent).toEqual(expect.arrayContaining(['777', '778']));
    expect(getSyncStatus().state).toBe('idle');
  });

  it('receiving a purchase order goes through receive_po, not a status write', async () => {
    actions.upsertVendor({ id: 'v1', name: 'Wholesale', leadDays: 2, prices: {} });
    await settle();
    // the fake server returns no rows on reload, so seed the PO locally and treat it as already saved
    const po = { id: 'po1', number: 7001, vendorId: 'v1', status: 'sent' as const, createdAt: new Date().toISOString(), lines: [{ priceItemId: 'p1', qty: 2, costCents: 100, location: 'Shop' }] };
    const { replaceState } = await import('../store');
    replaceState({ ...get(), pos: [po] });
    await settle(); h.calls.length = 0;
    actions.setPoStatus('po1', 'received');
    await settle();
    expect(rpcs('receive_po')).toHaveLength(1);
    for (const c of writes('purchase_orders')) for (const r of c.payload as any[]) expect(r.status).toBeUndefined();
  });
});

describe('fleet portal user', () => {
  it('decides a quote through decide_quote and never writes the quote row', async () => {
    await startAs('fleet');
    const { replaceState } = await import('../store');
    const q = { id: 'q1', number: 1, title: 'Steer pair', province: 'ON' as const, lines: [], status: 'sent' as const, createdAt: new Date().toISOString() };
    replaceState({ ...get(), quotes: [q] });
    await settle(); h.calls.length = 0;
    actions.decideQuote('q1', true, 'ok go');
    await settle();
    expect(rpcs('decide_quote')).toHaveLength(1);
    expect(rpcs('decide_quote')[0].args).toMatchObject({ p_quote: 'q1', p_ok: true, p_note: 'ok go' });
    expect(writes('quotes')).toHaveLength(0);
  });
});
