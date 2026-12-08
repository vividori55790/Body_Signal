import { describe, expect, it } from 'vitest';
import { calculateInsuranceClaimStatus } from './insurance';

describe('calculateInsuranceClaimStatus (Commercial Act Art. 662 compliance)', () => {
  const refDate = new Date(2026, 11, 8); // 2026-12-08

  it('rejects empty or invalid dates instead of falling back to today+3y (D-1095)', () => {
    for (const badDate of ['', '   ', 'not-a-date', '2026-02-30', '2026-13-01']) {
      const info = calculateInsuranceClaimStatus(badDate, 'pending', 3, refDate, 'ko');
      expect(info.urgency).toBe('invalid_date');
      expect(info.deadlineDate).toBe('');
      expect(info.recommendedLatestDate).toBe('');
      expect(info.daysRemaining).toBe(Number.POSITIVE_INFINITY);
      expect(info.badgeText).not.toContain('1095');
    }
  });

  it('computes 3-year statutory reference deadline from receipt/visit date', () => {
    const safe = calculateInsuranceClaimStatus('2026-12-08', 'pending', 3, refDate, 'ko');
    expect(safe.urgency).toBe('safe');
    expect(safe.deadlineDate).toBe('2029-12-08');
    expect(safe.recommendedLatestDate).toBe('2029-11-24');
    expect(safe.daysRemaining).toBe(1096); // 2028 is leap year
  });

  it('classifies expired, D-Day, critical (<=14d), and soon (<=60d) accurately', () => {
    const expired = calculateInsuranceClaimStatus('2023-12-07', 'pending', 3, refDate, 'en');
    expect(expired.urgency).toBe('expired');
    expect(expired.daysRemaining).toBe(-1);

    const dDay = calculateInsuranceClaimStatus('2023-12-08', 'pending', 3, refDate, 'en');
    expect(dDay.urgency).toBe('critical');
    expect(dDay.daysRemaining).toBe(0);

    const critical = calculateInsuranceClaimStatus('2023-12-20', 'pending', 3, refDate, 'ko');
    expect(critical.urgency).toBe('critical');
    expect(critical.daysRemaining).toBe(12);

    const soon = calculateInsuranceClaimStatus('2024-01-15', 'pending', 3, refDate, 'ko');
    expect(soon.urgency).toBe('soon');
    expect(soon.daysRemaining).toBeGreaterThan(14);
    expect(soon.daysRemaining).toBeLessThanOrEqual(60);
  });

  it('preserves claimed and not_applicable statuses safely even with empty dates', () => {
    const claimed = calculateInsuranceClaimStatus('', 'claimed', 3, refDate, 'ko');
    expect(claimed.urgency).toBe('claimed');
    expect(claimed.deadlineDate).toBe('');

    const na = calculateInsuranceClaimStatus('', 'not_applicable', 3, refDate, 'en');
    expect(na.urgency).toBe('not_applicable');
  });
});
