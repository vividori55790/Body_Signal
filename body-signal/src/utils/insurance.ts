import { addYears, subDays, differenceInCalendarDays, format, parseISO, isValid } from 'date-fns';

export type ClaimUrgency =
  | 'claimed'
  | 'not_applicable'
  | 'invalid_date'
  | 'expired'
  | 'critical'
  | 'soon'
  | 'safe';

export interface InsuranceDeadlineInfo {
  diagnosisDate: string;
  deadlineDate: string;
  recommendedLatestDate: string;
  daysRemaining: number;
  urgency: ClaimUrgency;
  badgeText: string;
}

const STRICT_YMD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseStrictIsoDate(dateStr: string): Date | null {
  const trimmed = (dateStr || '').trim();
  if (!trimmed) return null;

  const ymdMatch = trimmed.match(STRICT_YMD_REGEX);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const candidate = new Date(year, month - 1, day);
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month - 1 &&
      candidate.getDate() === day
    ) {
      return candidate;
    }
    return null;
  }

  const parsed = parseISO(trimmed);
  return isValid(parsed) ? parsed : null;
}

/**
 * Calculates a reference claim deadline window (default: 3 years under Korean
 * Commercial Act Art. 662) from an individual visit / medical receipt payment date,
 * plus a 14-day reference buffer date. Actual statutory accrual depends on the
 * individual receipt date and insurance policy terms.
 */
export function calculateInsuranceClaimStatus(
  diagnosisDateStr: string,
  claimStatus: 'pending' | 'claimed' | 'not_applicable' = 'pending',
  years: number = 3,
  referenceDate: Date = new Date(),
  lang: string = 'ko'
): InsuranceDeadlineInfo {
  const isEn = lang.toLowerCase().startsWith('en');

  if (claimStatus === 'claimed') {
    const parsed = parseStrictIsoDate(diagnosisDateStr);
    const deadline = parsed ? addYears(parsed, Math.max(1, years)) : null;
    const recommendedLatest = deadline ? subDays(deadline, 14) : null;
    const refDay = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
    const daysRemaining = deadline
      ? differenceInCalendarDays(
          new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate()),
          refDay
        )
      : 0;
    return {
      diagnosisDate: diagnosisDateStr,
      deadlineDate: deadline ? format(deadline, 'yyyy-MM-dd') : '',
      recommendedLatestDate: recommendedLatest ? format(recommendedLatest, 'yyyy-MM-dd') : '',
      daysRemaining,
      urgency: 'claimed',
      badgeText: isEn ? 'Claimed' : '청구 완료',
    };
  }

  if (claimStatus === 'not_applicable') {
    const parsed = parseStrictIsoDate(diagnosisDateStr);
    const deadline = parsed ? addYears(parsed, Math.max(1, years)) : null;
    const recommendedLatest = deadline ? subDays(deadline, 14) : null;
    const refDay = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
    const daysRemaining = deadline
      ? differenceInCalendarDays(
          new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate()),
          refDay
        )
      : 0;
    return {
      diagnosisDate: diagnosisDateStr,
      deadlineDate: deadline ? format(deadline, 'yyyy-MM-dd') : '',
      recommendedLatestDate: recommendedLatest ? format(recommendedLatest, 'yyyy-MM-dd') : '',
      daysRemaining,
      urgency: 'not_applicable',
      badgeText: isEn ? 'N/A' : '청구 대상 아님',
    };
  }

  const parsed = parseStrictIsoDate(diagnosisDateStr);
  if (!parsed) {
    return {
      diagnosisDate: diagnosisDateStr,
      deadlineDate: '',
      recommendedLatestDate: '',
      daysRemaining: Number.POSITIVE_INFINITY,
      urgency: 'invalid_date',
      badgeText: isEn ? 'Invalid Date' : '날짜 확인 필요',
    };
  }

  const deadline = addYears(parsed, Math.max(1, years));
  const recommendedLatest = subDays(deadline, 14);

  const refDay = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const deadlineDay = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
  const daysRemaining = differenceInCalendarDays(deadlineDay, refDay);

  const deadlineDate = format(deadline, 'yyyy-MM-dd');
  const recommendedLatestDate = format(recommendedLatest, 'yyyy-MM-dd');

  if (daysRemaining < 0) {
    return {
      diagnosisDate: diagnosisDateStr,
      deadlineDate,
      recommendedLatestDate,
      daysRemaining,
      urgency: 'expired',
      badgeText: isEn ? `Expired (${Math.abs(daysRemaining)}d ago)` : `참고 시효 경과 (${Math.abs(daysRemaining)}일)`,
    };
  }

  if (daysRemaining === 0) {
    return {
      diagnosisDate: diagnosisDateStr,
      deadlineDate,
      recommendedLatestDate,
      daysRemaining,
      urgency: 'critical',
      badgeText: isEn ? 'Ref. Due Today (D-Day)' : '참고 마감 D-Day',
    };
  }

  if (daysRemaining <= 14) {
    return {
      diagnosisDate: diagnosisDateStr,
      deadlineDate,
      recommendedLatestDate,
      daysRemaining,
      urgency: 'critical',
      badgeText: isEn ? `Due Soon D-${daysRemaining}` : `마감 임박 D-${daysRemaining}`,
    };
  }

  if (daysRemaining <= 60) {
    return {
      diagnosisDate: diagnosisDateStr,
      deadlineDate,
      recommendedLatestDate,
      daysRemaining,
      urgency: 'soon',
      badgeText: isEn ? `Upcoming D-${daysRemaining}` : `마감 주의 D-${daysRemaining}`,
    };
  }

  return {
    diagnosisDate: diagnosisDateStr,
    deadlineDate,
    recommendedLatestDate,
    daysRemaining,
    urgency: 'safe',
    badgeText: isEn ? `Ref. D-${daysRemaining}` : `참고 기한 D-${daysRemaining}`,
  };
}
