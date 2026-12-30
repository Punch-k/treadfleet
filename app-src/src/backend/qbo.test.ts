import { describe, expect, it } from 'vitest';
const { signState, verifyState, ql } = await import('../../supabase/functions/_shared/qbo');

describe('QuickBooks OAuth state', () => {
  it('round-trips, and rejects tampering, the wrong secret and expiry', async () => {
    const now = 1_800_000_000_000;
    const s = await signState({ c: 'co-1', r: 'https://punch-k.github.io/treadfleet/app/' }, 'k1', 600, now);
    expect(await verifyState(s, 'k1', now + 1000)).toEqual({ c: 'co-1', r: 'https://punch-k.github.io/treadfleet/app/' });
    expect(await verifyState(s, 'k2', now + 1000)).toBeNull();
    expect(await verifyState(s, 'k1', now + 601_000)).toBeNull();
    const [body, sig] = s.split('.');
    const forged = btoa(JSON.stringify({ c: 'co-2', r: 'x', e: 9e9 })).replace(/=+$/, '');
    expect(await verifyState(`${forged}.${sig}`, 'k1', now)).toBeNull();
    expect(await verifyState(`${body}.`, 'k1', now)).toBeNull();
    expect(await verifyState('junk', 'k1', now)).toBeNull();
  });
  it('escapes query literals', () => {
    expect(ql("O'Brien Haulage")).toBe("'O\\'Brien Haulage'");
  });
});
