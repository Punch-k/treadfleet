// Extraction evaluation harness. Run: npm test
// Rule: on SAFETY fields (wheel position, tire size, torque) a WRONG value fails the suite; a MISSING value is
// acceptable (the app asks the technician), but is reported so recall can be improved.
// Every case is also checked for invented values (a field present that the transcript never stated, e.g. casingOk).
import { describe, expect, it } from 'vitest';
import { localExtract } from '../domain/localExtract';
import { checkTorque } from '../domain/specs';
import type { ExtractedJob, WheelPosition } from '../domain/types';
import { CASES, type ExpectedWheel } from './cases';

const SAFETY = new Set(['position', 'installedSize', 'torqueFtLb']);
type Outcome = 'correct' | 'missing' | 'wrong';
const samePos = (a?: WheelPosition, b?: WheelPosition) => !!a && !!b && a.axle === b.axle && a.side === b.side && (a.pos ?? null) === (b.pos ?? null);
const eq = (k: string, got: unknown, want: unknown) => (k === 'position' ? samePos(got as WheelPosition, want as WheelPosition) : got === want);

interface Row { caseId: string; field: string; outcome: Outcome; got?: unknown; want?: unknown; safety: boolean }

function score(extract: (t: string) => ExtractedJob): Row[] {
  const rows: Row[] = [];
  for (const c of CASES) {
    const x = extract(c.transcript);
    for (const k of ['unit', 'roadCall', 'labourHours'] as const) {
      if (c.expect[k] === undefined) {
        if (k === 'unit' && x.unit !== undefined) rows.push({ caseId: c.id, field: k, outcome: 'wrong', got: x.unit, want: '(not stated)', safety: false });
        continue;
      }
      const got = x[k];
      rows.push({ caseId: c.id, field: k, outcome: got === undefined ? 'missing' : got === c.expect[k] ? 'correct' : 'wrong', got, want: c.expect[k], safety: false });
    }
    (c.expect.wheels ?? []).forEach((w: ExpectedWheel, i) => {
      // match by position when possible, else by order
      const gw = x.wheels.find(g => samePos(g.position, w.position)) ?? x.wheels[i];
      for (const [k, want] of Object.entries(w)) {
        const got = gw ? (gw as Record<string, unknown>)[k] : undefined;
        rows.push({ caseId: c.id, field: `wheel.${k}`, outcome: got === undefined ? 'missing' : eq(k, got, want) ? 'correct' : 'wrong', got, want, safety: SAFETY.has(k) });
      }
      // invented values: casingOk / torque present though the case does not state them
      if (gw) for (const k of ['casingOk', 'torqueFtLb'] as const) {
        if (w[k] === undefined && gw[k] !== undefined && !(k === 'torqueFtLb' && /torqu|serr/i.test(c.transcript)))
          rows.push({ caseId: c.id, field: `wheel.${k}`, outcome: 'wrong', got: gw[k], want: '(not stated)', safety: k === 'torqueFtLb' });
      }
    });
  }
  return rows;
}

describe('extraction evaluation (rule-based extractor)', () => {
  const rows = score(localExtract);
  const wrongSafety = rows.filter(r => r.safety && r.outcome === 'wrong');
  const wrongOther = rows.filter(r => !r.safety && r.outcome === 'wrong');

  it('report', () => {
    const by = new Map<string, Record<Outcome, number>>();
    for (const r of rows) { const b = by.get(r.field) ?? { correct: 0, missing: 0, wrong: 0 }; b[r.outcome]++; by.set(r.field, b); }
    const lines = [...by].map(([f, b]) => `${f.padEnd(22)} correct ${String(b.correct).padStart(3)}  missing ${String(b.missing).padStart(3)}  wrong ${String(b.wrong).padStart(3)}`);
    const tot = rows.reduce((a, r) => (a[r.outcome]++, a), { correct: 0, missing: 0, wrong: 0 } as Record<Outcome, number>);
    console.log(`\nExtraction eval: ${CASES.length} cases, ${rows.length} checks -> ${tot.correct} correct, ${tot.missing} missing (asked), ${tot.wrong} wrong\n` + lines.join('\n') +
      (wrongSafety.length + wrongOther.length ? '\nWRONG:\n' + [...wrongSafety, ...wrongOther].map(r => `  ${r.caseId} ${r.field}: got ${JSON.stringify(r.got)} want ${JSON.stringify(r.want)}`).join('\n') : ''));
    expect(rows.length).toBeGreaterThan(0);
  });

  it('never produces a wrong safety value (position, tire size, torque)', () => { expect(wrongSafety).toEqual([]); });
  it('never invents or misreads unit, road call or hours', () => { expect(wrongOther).toEqual([]); });
});

describe('torque spec check', () => {
  it('flags 45 ft-lb as low for a hub-piloted wheel', () => { expect(checkTorque(45, 'hub-piloted-m22').status).toBe('low'); });
  it('flags 600 ft-lb as high', () => { expect(checkTorque(600, 'hub-piloted-m22').status).toBe('high'); });
  it('accepts 475 ft-lb', () => { expect(checkTorque(475, 'hub-piloted-m22').status).toBe('ok'); });
  it('asks when the wheel system is unknown', () => { expect(checkTorque(475, undefined).status).toBe('unknown-system'); });
});
