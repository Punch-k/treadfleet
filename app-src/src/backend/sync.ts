/* eslint-disable @typescript-eslint/no-explicit-any -- generic record<->row mapping across 25 collections; rows are validated by the database */
// Hosted sync: loads the signed-in user's company into the store, then writes each change back to Supabase.
// The database is the authority. Row-level security decides what each role may read or write; money steps
// (approve, send invoice, receive stock, decide a quote) go through server functions only. If the server refuses a
// change, the store is reloaded from the server so the screen never shows something that was not saved.
import { validateRows } from './validate';
import type { State, Role } from '../store';
import { get, subscribe, replaceState } from '../store';
import { sb } from './supabase';
import { MAPPERS, CHILDREN, attachChildren, companyFromRow, companyToRow, type Ctx, type Row } from './mappers';
import { clearSnapshot, diffLocal, hasChanges, isNetworkError, loadSnapshot, rebase, saveSnapshot, snapshotKey } from './outbox';

export interface Membership { companyId: string; role: 'owner' | 'office' | 'tech' | 'fleet'; fleetId?: string; userId: string; displayName?: string }
export type SyncStatus = { state: 'idle' | 'loading' | 'saving' | 'error' | 'offline'; message?: string; at?: string };

let status: SyncStatus = { state: 'idle' };
const statusSubs = new Set<() => void>();
const setStatus = (s: SyncStatus) => { status = s; statusSubs.forEach(f => f()); };
export const getSyncStatus = () => status;
export const onSyncStatus = (f: () => void) => { statusSubs.add(f); return () => statusSubs.delete(f); };

let member: Membership | null = null;
let last: State | null = null;       // the last state known to match the server
let unsub: (() => void) | null = null;
let queue: Promise<void> = Promise.resolve();
let applyingServer = false;

export async function myMemberships(): Promise<Membership[]> {
  const { data: u } = await sb().auth.getUser();
  if (!u.user) return [];
  const { data, error } = await sb().from('members').select('company_id, role, fleet_id, display_name').eq('user_id', u.user.id);
  if (error) throw error;
  return (data ?? []).map(r => ({ companyId: r.company_id, role: r.role, fleetId: r.fleet_id ?? undefined, displayName: r.display_name ?? undefined, userId: u.user!.id }));
}

/** New business: creates the company with the signed-in user as owner (server function). */
export async function createCompany(name: string, province: string, displayName?: string): Promise<string> {
  const { data, error } = await sb().rpc('create_company', { p_name: name, p_province: province, p_display_name: displayName ?? null });
  if (error) throw error;
  return data as string;
}

const appRole = (r: Membership['role']): Role => (r === 'fleet' ? 'fleet' : r === 'tech' ? 'tech' : 'owner');

async function loadAll(m: Membership): Promise<State> {
  const base = get();
  const { data: co, error: ce } = await sb().from('companies').select('*').eq('id', m.companyId).single();
  if (ce) throw ce;
  const tables = [...new Set([...MAPPERS.map(x => x.table), ...CHILDREN.map(x => x.table)])];
  const results = await Promise.all(tables.map(t => sb().from(t).select('*').eq('company_id', m.companyId).limit(10000)));
  const rows: Record<string, Row[]> = {};
  tables.forEach((t, i) => {
    const r = results[i];
    // A role that may not read a table gets zero rows from RLS, not an error; a real error stops the load.
    if (r.error) throw new Error(`${t}: ${r.error.message}`);
    rows[t] = (r.data ?? []) as Row[];
  });
  let s: State = { ...base, company: companyFromRow(co as Row), role: appRole(m.role), portalFleetId: m.fleetId };
  const ctx: Ctx = { companyId: m.companyId, state: s };
  for (const mp of MAPPERS) (s as any)[mp.coll] = rows[mp.table].map(r => mp.fromRow(r, ctx));
  s = attachChildren(s, rows);
  if (m.role === 'tech') s.techId = (s.techs as any[]).find(t => t.userId === m.userId)?.id ?? s.techId;
  return s;
}

export async function start(m: Membership) {
  member = m;
  setStatus({ state: 'loading' });
  const key = snapshotKey(m.userId, m.companyId);
  const snap = await loadSnapshot(key);
  let s: State;
  try { s = await loadAll(m); } catch (e) {
    // no signal: open with what this phone saved last time, and keep trying in the background
    if (!snap || !isNetworkError(e)) throw e;
    applyingServer = true; replaceState({ ...snap.local, lang: get().lang }); applyingServer = false;
    last = snap.server; offlineStart = true;
    subscribeLocal(); scheduleRetry();
    setStatus({ state: 'offline', message: OFFLINE_MSG });
    return;
  }
  offlineStart = false;
  const pending = snap ? diffLocal(snap.server, snap.local) : null;
  applyingServer = true; replaceState(pending && hasChanges(pending) ? rebase(s, pending) : s); applyingServer = false;
  last = s;
  subscribeLocal();
  listenLive(m.companyId);
  if (last !== get()) queue = queue.then(push).catch(() => undefined);   // send what was saved on the phone
  else { cacheSoon(); setStatus({ state: 'idle', at: new Date().toISOString() }); }
}

const OFFLINE_MSG = 'No signal. Your changes are saved on this phone and will send automatically.';
let offlineStart = false;
let retryTimer: ReturnType<typeof setInterval> | null = null;
let cacheTimer: ReturnType<typeof setTimeout> | null = null;
function subscribeLocal() {
  unsub?.();
  unsub = subscribe(() => { if (!applyingServer) { cacheSoon(); queue = queue.then(push).catch(() => undefined); } });
}
/** Keep a copy on the device: server truth + what the screen shows (which includes unsent changes). */
function cacheSoon() {
  if (cacheTimer) clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => { if (member && last) void saveSnapshot({ key: snapshotKey(member.userId, member.companyId), savedAt: new Date().toISOString(), server: last, local: get() }); }, 400);
}
function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setInterval(() => { void retryNow(); }, 20000);
}
async function retryNow() {
  if (!member) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (offlineStart) { try { await start(member); } catch { /* still offline */ } return; }
  queue = queue.then(() => reload()).catch(() => undefined);
}
function clearRetry() { if (retryTimer) { clearInterval(retryTimer); retryTimer = null; } }
if (typeof window !== 'undefined') window.addEventListener('online', () => { void retryNow(); });

// Live updates: when anyone in the company changes a row (another tech, the office, the fleet approving a quote),
// reload. Row-level security applies to the change feed, so each person only hears about rows they may read.
let live: ReturnType<ReturnType<typeof sb>['channel']> | null = null;
let liveTimer: ReturnType<typeof setTimeout> | null = null;
const LIVE_TABLES = ['jobs', 'job_lines', 'quotes', 'service_requests', 'units', 'tires', 'technicians', 'purchase_orders', 'payments', 'dvirs'];
function listenLive(companyId: string) {
  void live?.unsubscribe();
  live = sb().channel(`co-${companyId}`);
  for (const t of LIVE_TABLES) live.on('postgres_changes' as never, { event: '*', schema: 'public', table: t, filter: `company_id=eq.${companyId}` } as never, () => scheduleReload());
  live.subscribe();
}
function scheduleReload() {
  if (liveTimer) clearTimeout(liveTimer);
  // wait for our own pending writes to finish, then pull once for a burst of changes
  liveTimer = setTimeout(() => { queue = queue.then(() => reload()).catch(() => undefined); }, 700);
}

/** Signing out also removes this company's data from the phone (shared devices in the shop). */
export async function signOut() {
  const m = member; stop();
  if (m) { await clearSnapshot(snapshotKey(m.userId, m.companyId)); try { localStorage.removeItem(`treadfleet-member:${m.userId}`); } catch { /* ignore */ } }
  await sb().auth.signOut();
}

export function stop() { unsub?.(); unsub = null; member = null; last = null; clearRetry(); void live?.unsubscribe(); live = null; }

/** Pulls the server's latest data. Unsent changes on this phone are replayed on top (unless the server refused them). */
export async function reload(discardLocal = false) {
  if (!member || !last) return;
  const pending = discardLocal ? null : diffLocal(last, get());
  const s = await loadAll(member);
  const keep = { lang: get().lang, onboarding: get().onboarding, value: get().value };
  applyingServer = true; replaceState({ ...(pending && hasChanges(pending) ? rebase(s, pending) : s), ...keep }); applyingServer = false;
  last = { ...s, ...keep };
  cacheSoon();
  if (pending && hasChanges(pending)) queue = queue.then(push).catch(() => undefined);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const FROZEN = ['approved', 'sent', 'closed'];

/** Sending goes through the send-invoice function: it numbers the invoice (send_invoice() as the caller),
 *  creates the card payment link, and emails the PDF to the fleet. */
async function sendInvoice(jobId: string) {
  const { data, error } = await sb().functions.invoke('send-invoice', { body: { job_id: jobId } });
  if (error) throw new Error(error.message);
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data;
}

async function call(fn: string, args: Record<string, unknown>) {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

async function push() {
  if (!member || !last) return;
  const prev = last, next = get();
  if (prev === next) return;
  const cid = member.companyId;
  const ctx: Ctx = { companyId: cid, state: next };
  const db = sb();
  setStatus({ state: 'saving' });
  try {
    if (next.company && !same(prev.company, next.company) && member.role === 'owner') {
      const { error } = await db.from('companies').update(companyToRow(next.company)).eq('id', cid);
      if (error) throw error;
    }
    const rpcs: Array<() => Promise<unknown>> = [];
    const alerts: string[] = [];   // jobs newly dispatched to a tech: phone alert, best effort
    for (const mp of MAPPERS) {
      const a = (prev as any)[mp.coll] as any[], b = (next as any)[mp.coll] as any[];
      if (a === b) continue;
      const before = new Map(a.map(x => [mp.key(x), x]));
      const after = new Map(b.map(x => [mp.key(x), x]));
      const upserts: Row[] = [];
      for (const [k, rec] of after) {
        const old = before.get(k);
        if (old && same(old, rec)) continue;
        if (old && mp.appendOnly) continue;
        const row = mp.toRow(rec, ctx);
        // child collections are synced separately; compare only the parent's own fields
        if (old && CHILDREN.some(c => c.coll === mp.coll)) {
          const strip = (r: any) => { const rest = { ...r }; delete rest.lines; delete rest.torque; delete rest.prices; return rest; };
          if (!same(strip(old), strip(rec))) upserts.push({ ...row, company_id: cid });
        } else upserts.push({ ...row, company_id: cid });
        // server-only transitions
        if (mp.coll === 'jobs') {
          if (rec.status === 'approved' && (!old || !FROZEN.includes(old.status))) rpcs.push(() => call('approve_job', { p_job: rec.id }));
          // approved -> sent (office sends later) and recorded -> sent (tech sends from the truck) both go to the server
          if (rec.status === 'sent' && old?.status !== 'sent' && old?.status !== 'closed') rpcs.push(() => sendInvoice(rec.id));
          if (rec.techName && rec.techName !== old?.techName && !FROZEN.includes(rec.status)) alerts.push(rec.id);
        }
        if (mp.coll === 'pos' && old?.status !== 'received' && rec.status === 'received') rpcs.push(() => call('receive_po', { p_po: rec.id }));
        if (mp.coll === 'quotes' && old?.status === 'sent' && (rec.status === 'approved' || rec.status === 'declined') && member.role === 'fleet') {
          upserts.pop();   // a fleet decides through decide_quote, never by writing the quote
          rpcs.push(() => call('decide_quote', { p_quote: rec.id, p_ok: rec.status === 'approved', p_note: rec.decisionNote ?? null }));
        }
      }
      if (upserts.length) {
        validateRows(mp.table, upserts, (next.lang ?? 'en') as 'en' | 'fr');
        const q = mp.appendOnly ? db.from(mp.table).insert(upserts) : db.from(mp.table).upsert(upserts, { onConflict: mp.conflict ?? 'id' });
        const { error } = await q;
        if (error) throw new Error(`${mp.table}: ${error.message}`);
      }
      if (!mp.appendOnly) {
        const gone = [...before.keys()].filter(k => !after.has(k));
        if (gone.length && !mp.conflict) {
          const { error } = await db.from(mp.table).delete().eq('company_id', cid).in('id', gone);
          if (error) throw new Error(`${mp.table}: ${error.message}`);
        }
      }
    }
    for (const ch of CHILDREN) {
      const a = (prev as any)[ch.coll] as any[], b = (next as any)[ch.coll] as any[];
      if (a === b) continue;
      const before = new Map(a.map(x => [ch.parentKey(x), x]));
      for (const p of b) {
        const o = before.get(p.id);
        const rowsA = o ? ch.rows(o, ctx) : [], rowsB = ch.rows(p, ctx);
        if (same(rowsA, rowsB) || !ch.editable(o ?? p)) continue;
        const del = await db.from(ch.table).delete().eq(ch.parentCol, p.id);
        if (del.error) throw new Error(`${ch.table}: ${del.error.message}`);
        if (rowsB.length) {
          const ins = await db.from(ch.table).insert(rowsB.map(r => ({ ...r, company_id: cid })));
          if (ins.error) throw new Error(`${ch.table}: ${ins.error.message}`);
        }
      }
    }
    for (const r of rpcs) await r();
    for (const id of alerts) db.functions.invoke('push-notify', { body: { job_id: id } }).catch(() => undefined);
    last = next;
    // server functions set invoice numbers and dates; fetch them back
    if (rpcs.length) await reload();
    clearRetry(); cacheSoon();
    setStatus({ state: 'idle', at: new Date().toISOString() });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (isNetworkError(e)) {
      // keep the change on this phone; it goes out when the signal is back
      setStatus({ state: 'offline', message: OFFLINE_MSG });
      cacheSoon(); scheduleRetry();
      return;
    }
    setStatus({ state: 'error', message: msg });
    // the server said no: never show refused data as saved, go back to what the server has
    try { await reload(true); } catch { /* keep current screen; banner shows the error */ }
  }
}

/** Fleet users and technicians get fresh data on focus; cheap and avoids stale screens without realtime. */
if (typeof window !== 'undefined') window.addEventListener('focus', () => { if (member) queue = queue.then(() => reload()).catch(() => undefined); });

/** tests: wait until queued saves finish */
export const _flush = () => queue;

// ---------- people & access (hosted mode) ----------
export interface Person { userId: string; role: Membership['role']; fleetId?: string; displayName?: string; email?: string }
export interface Invite { id: string; email: string; role: 'office' | 'tech' | 'fleet'; fleetId?: string; displayName?: string; createdAt: string; expiresAt: string; acceptedAt?: string; revokedAt?: string }
const cid = () => { if (!member) throw new Error('not signed in'); return member.companyId; };

export async function listPeople(): Promise<{ people: Person[]; invites: Invite[] }> {
  const [p, i] = await Promise.all([
    sb().rpc('company_members', { p_company: cid() }),
    sb().from('invitations').select('*').eq('company_id', cid()).order('created_at', { ascending: false }).limit(200),
  ]);
  if (p.error) throw new Error(p.error.message);
  if (i.error) throw new Error(i.error.message);
  return {
    people: (p.data ?? []).map((r: any) => ({ userId: r.user_id, role: r.role, fleetId: r.fleet_id ?? undefined, displayName: r.display_name ?? undefined, email: r.email ?? undefined })),
    invites: (i.data ?? []).map((r: any) => ({ id: r.id, email: r.email, role: r.role, fleetId: r.fleet_id ?? undefined, displayName: r.display_name ?? undefined, createdAt: r.created_at, expiresAt: r.expires_at, acceptedAt: r.accepted_at ?? undefined, revokedAt: r.revoked_at ?? undefined })),
  };
}

/** Creates the invitation (database checks who may invite whom), then asks the server to email a sign-in link. */
export async function invitePerson(p: { email: string; role: Invite['role']; fleetId?: string; techId?: string; name?: string }): Promise<{ emailed: boolean; reason?: string }> {
  const id = await call('create_invite', { p_company: cid(), p_email: p.email, p_role: p.role, p_fleet: p.fleetId ?? null, p_tech: p.techId ?? null, p_name: p.name ?? null }) as string;
  const back = `${location.origin}${location.pathname}`;
  const { data, error } = await sb().functions.invoke('invite-member', { body: { invite_id: id, redirect_to: back } });
  if (error) return { emailed: false, reason: error.message };
  return { emailed: !!(data as any)?.sent };
}
export const revokeInvite = (id: string) => call('revoke_invite', { p_invite: id });
export const removePerson = (userId: string) => call('remove_member', { p_company: cid(), p_user: userId });
/** Called after sign-in when the URL carries ?invite=<id>. */
export const acceptInvite = (id: string) => call('accept_invite', { p_invite: id });
