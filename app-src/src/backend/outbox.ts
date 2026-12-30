/* eslint-disable @typescript-eslint/no-explicit-any -- generic record collections */
// Offline outbox for the hosted app. Field crews work in yards and on highways with no signal:
//  - every synced state is cached on the device (IndexedDB) so the app opens with no network;
//  - when a save fails because the network is down, the change stays on the device (never discarded) and is retried;
//  - when the app comes back online it reloads the server's latest data and replays the device's own changes on top
//    (record by record), so it never wipes out what others changed meanwhile.
import type { State } from '../store';
import { MAPPERS } from './mappers';

export interface Snapshot { key: string; savedAt: string; server: State; local: State }

/** Network trouble (retry later) vs the server saying no (show the error, reload). */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /failed to fetch|failed to send a request|networkerror|network request failed|load failed|fetch failed|err_internet|err_network|timed? ?out|aborterror|offline/i.test(m);
}

export interface Changes { upserts: Record<string, any[]>; deletes: Record<string, string[]>; company?: any }

/** What the device changed since it last matched the server: per collection, records added/edited and removed. */
export function diffLocal(server: State, local: State): Changes {
  const out: Changes = { upserts: {}, deletes: {} };
  for (const mp of MAPPERS) {
    const a = ((server as any)[mp.coll] ?? []) as any[], b = ((local as any)[mp.coll] ?? []) as any[];
    if (a === b) continue;
    const before = new Map(a.map(x => [mp.key(x), JSON.stringify(x)]));
    const after = new Set(b.map(x => mp.key(x)));
    const up = b.filter(x => before.get(mp.key(x)) !== JSON.stringify(x));
    const del = [...before.keys()].filter(k => !after.has(k));
    if (up.length) out.upserts[mp.coll as string] = up;
    if (del.length) out.deletes[mp.coll as string] = del;
  }
  if (JSON.stringify(server.company) !== JSON.stringify(local.company)) out.company = local.company;
  return out;
}

export const hasChanges = (c: Changes) => !!c.company || Object.keys(c.upserts).length > 0 || Object.keys(c.deletes).length > 0;

/** Replays the device's changes on top of fresh server data. */
export function rebase(fresh: State, c: Changes): State {
  const s: any = { ...fresh };
  for (const mp of MAPPERS) {
    const coll = mp.coll as string; const up = c.upserts[coll] ?? [], del = new Set(c.deletes[coll] ?? []);
    if (!up.length && !del.size) continue;
    const byKey = new Map(up.map(x => [mp.key(x), x]));
    const kept = ((fresh as any)[coll] ?? []).filter((x: any) => !del.has(mp.key(x))).map((x: any) => byKey.get(mp.key(x)) ?? x);
    const present = new Set(kept.map((x: any) => mp.key(x)));
    s[coll] = [...kept, ...up.filter(x => !present.has(mp.key(x)))];
  }
  if (c.company && fresh.company) s.company = { ...fresh.company, ...c.company, nextInvoiceNo: fresh.company.nextInvoiceNo };
  return s as State;
}

// ---- tiny IndexedDB store (one object store, keyed by user+company) ----
const DB = 'treadfleet', STORE = 'snapshots';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'key' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => { const t = db.transaction(STORE, mode); const r = f(t.objectStore(STORE)); r.onsuccess = () => res(r.result as T); r.onerror = () => rej(r.error); });
}
export const snapshotKey = (userId: string, companyId: string) => `${userId}:${companyId}`;
export async function saveSnapshot(s: Snapshot) { try { await tx('readwrite', st => st.put(JSON.parse(JSON.stringify(s)))); } catch { /* storage full or blocked: app still works online */ } }
export async function loadSnapshot(key: string): Promise<Snapshot | undefined> { try { return await tx<Snapshot | undefined>('readonly', st => st.get(key)); } catch { return undefined; } }
export async function clearSnapshot(key: string) { try { await tx('readwrite', st => st.delete(key)); } catch { /* ignore */ } }
