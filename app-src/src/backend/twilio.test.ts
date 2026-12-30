import { describe, expect, it } from 'vitest';
const { e164, twilioSignature, validTwilioRequest, smsText } = await import('../../supabase/functions/_shared/twilio');

describe('Twilio helpers', () => {
  it('normalises North American numbers', () => {
    expect(e164('(403) 555-0100')).toBe('+14035550100'); expect(e164('1-403-555-0100')).toBe('+14035550100'); expect(e164('+1 403 555 0100')).toBe('+14035550100');
    expect(e164('555-0100')).toBeNull(); expect(e164('+44 20 7946 0958')).toBeNull(); expect(e164(undefined)).toBeNull();
  });
  it("matches Twilio's documented signature example", async () => {
    // Twilio's documented example (https://www.twilio.com/docs/usage/webhooks/webhooks-security); verified against the official twilio npm library
    const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';   // matches twilio.getExpectedTwilioSignature()
    const params = { CallSid: 'CA1234567890ABCDE', Caller: '+12349013030', Digits: '1234', From: '+12349013030', To: '+18005551212' };
    expect(await twilioSignature('12345', url, params)).toBe('0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
    expect(await validTwilioRequest('12345', url, params, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=')).toBe(true);
    expect(await validTwilioRequest('12345', url, { ...params, Digits: '9999' }, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=')).toBe(false);
    expect(await validTwilioRequest('12345', url, params, null)).toBe(false);
  });
  it('writes short bilingual job texts', () => {
    const j = { number: 1042, unit: '8776', location: 'Hwy 2 km 14', po: 'EB44', lat: 51.05, lng: -114.07, tech_name: 'Sam' };
    expect(smsText('dispatch', 'en', 'Prairie Tire', j)).toBe('Prairie Tire: new job #1042 unit 8776 at Hwy 2 km 14 PO EB44. https://maps.google.com/?q=51.05,-114.07');
    expect(smsText('on_the_way', 'fr', 'Pneus Prairie', j)).toBe('Pneus Prairie: Sam est en route pour unité 8776.');
    expect(smsText('done', 'en', 'Prairie Tire', j, 100)).toContain('re-torqued at 100 km');
    expect(smsText('retorque', 'en', 'Prairie Tire', j).length).toBeLessThan(160);
  });
});
