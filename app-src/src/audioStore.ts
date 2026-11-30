// Saves voice-note audio to the device (IndexedDB) in short chunks while recording, so a dropped call,
// app crash or dead battery loses seconds, not the note. On the next open the unfinished note is recovered.
const DB = 'treadfleet-audio', STORE = 'chunks';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(db => new Promise<T>((res, rej) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
}

export interface StoredChunk { session: string; type: string; data: Blob }

export const saveChunk = (c: StoredChunk) => tx('readwrite', s => s.add(c)).catch(() => undefined);
export const clearChunks = () => tx('readwrite', s => s.clear()).catch(() => undefined);

/** Returns the audio of a recording that never reached Stop (or undefined), and clears it from the device. */
export async function recoverUnfinished(): Promise<Blob | undefined> {
  if (typeof indexedDB === 'undefined') return undefined;
  const all = (await tx('readonly', s => s.getAll()).catch(() => [])) as StoredChunk[];
  if (!all.length) return undefined;
  const last = all[all.length - 1].session;
  const parts = all.filter(c => c.session === last);
  return new Blob(parts.map(c => c.data), { type: parts[0].type });
}
