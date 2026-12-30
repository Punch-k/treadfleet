/* eslint-disable @typescript-eslint/no-explicit-any -- loose fixtures for snapshot diffing */
import { describe, expect, it } from 'vitest';
import { diffLocal, hasChanges, isNetworkError, rebase } from './outbox';

const base: any = { fleets: [{ id: 'f1', name: 'A' }, { id: 'f2', name: 'B' }], jobs: [{ id: 'j1', status: 'recorded', lines: [] }], prices: [], company: { id: 'c', name: 'Shop', nextInvoiceNo: 10 } };

describe('offline outbox', () => {
  it('tells network trouble from a server refusal', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkError(new Error('FunctionsFetchError: Failed to send a request to the Edge Function'))).toBe(true);
    expect(isNetworkError(new Error('Load failed'))).toBe(true);
    expect(isNetworkError(new Error('jobs: new row violates row-level security policy'))).toBe(false);
  });
  it('finds only what the device changed', () => {
    const local = { ...base, jobs: [{ id: 'j1', status: 'recorded', lines: [{ id: 'l1' }] }, { id: 'j2', status: 'recorded', lines: [] }], fleets: [{ id: 'f1', name: 'A' }] };
    const c = diffLocal(base, local);
    expect(c.upserts.jobs.map((j: any) => j.id)).toEqual(['j1', 'j2']);
    expect(c.deletes.fleets).toEqual(['f2']);
    expect(c.upserts.fleets).toBeUndefined();
    expect(hasChanges(c)).toBe(true);
    expect(hasChanges(diffLocal(base, base))).toBe(false);
  });
  it("replays device changes on fresh server data without wiping other people's changes", () => {
    const local = { ...base, jobs: [{ id: 'j1', status: 'recorded', lines: [{ id: 'l1' }] }, { id: 'j2', status: 'recorded', lines: [] }], company: { ...base.company, name: 'Shop Ltd' } };
    const c = diffLocal(base, local);
    // meanwhile the office added fleet f3, renamed f2, and approved another invoice (counter moved)
    const fresh = { ...base, fleets: [{ id: 'f1', name: 'A' }, { id: 'f2', name: 'B2' }, { id: 'f3', name: 'C' }], jobs: [{ id: 'j1', status: 'recorded', lines: [] }, { id: 'j9', status: 'approved', lines: [] }], company: { ...base.company, nextInvoiceNo: 11 } };
    const out: any = rebase(fresh, c);
    expect(out.fleets.map((f: any) => f.name)).toEqual(['A', 'B2', 'C']);
    expect(out.jobs.map((j: any) => j.id)).toEqual(['j1', 'j9', 'j2']);
    expect(out.jobs[0].lines).toEqual([{ id: 'l1' }]);
    expect(out.company).toEqual({ id: 'c', name: 'Shop Ltd', nextInvoiceNo: 11 });
  });
});
