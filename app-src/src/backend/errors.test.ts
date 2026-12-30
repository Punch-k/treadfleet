import { describe, expect, it } from 'vitest';
import { scrub } from './errors';
describe('error report scrubbing', () => {
  it('masks emails and long numbers', () => {
    expect(scrub('bad ap@northline.ca card 4242424242424242 job 1240')).toBe('bad [email] card [number] job 1240');
  });
});
