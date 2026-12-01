import { describe, expect, it } from 'vitest';
import { inQuietHours, localHour, shouldHoldPush } from './quiet.ts';

describe('inQuietHours', () => {
  it('wraps midnight', () => {
    expect(inQuietHours(23, 22, 7)).toBe(true);
    expect(inQuietHours(3, 22, 7)).toBe(true);
    expect(inQuietHours(7, 22, 7)).toBe(false);
    expect(inQuietHours(12, 22, 7)).toBe(false);
  });
  it('handles a same-day window and an empty one', () => {
    expect(inQuietHours(13, 12, 14)).toBe(true);
    expect(inQuietHours(14, 12, 14)).toBe(false);
    expect(inQuietHours(3, 5, 5)).toBe(false);
  });
});

describe('localHour', () => {
  const t = new Date('2026-12-02T20:30:00Z');
  it('uses the runner\'s timezone', () => {
    expect(localHour('Asia/Kolkata', t)).toBe(2);        // 02:00 on 3 Dec
    expect(localHour('America/Los_Angeles', t)).toBe(12);
    expect(localHour('UTC', t)).toBe(20);
  });
  it('falls back to UTC for a missing or unknown zone', () => {
    expect(localHour(null, t)).toBe(20);
    expect(localHour('Not/AZone', t)).toBe(20);
  });
});

describe('shouldHoldPush', () => {
  const night = new Date('2026-12-02T20:30:00Z'); // 02:00 in Kolkata
  const kolkata = { timezone: 'Asia/Kolkata', quiet_start: 22, quiet_end: 7 };
  it('holds a kudos push at 2 am', () => expect(shouldHoldPush('kudos', kolkata, night)).toBe(true));
  it('does not hold a cheer or a zone attack', () => {
    expect(shouldHoldPush('cheer', kolkata, night)).toBe(false);
    expect(shouldHoldPush('zone_attacked', kolkata, night)).toBe(false);
  });
  it('does not hold in the afternoon', () => {
    expect(shouldHoldPush('comment', kolkata, new Date('2026-12-02T08:30:00Z'))).toBe(false); // 14:00 Kolkata
  });
  it('uses the 22 to 7 default when the profile has no window', () => {
    expect(shouldHoldPush('follow', { timezone: 'Asia/Kolkata' }, night)).toBe(true);
  });
  it('does nothing without a profile', () => expect(shouldHoldPush('kudos', null, night)).toBe(false));
});
