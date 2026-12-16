// 2027 criminal-record extract (výpis z rejstříku trestů pro práci s dětmi) verification per
// § 10 odst. 4 zákona č. 258/2000 Sb., effective 2027-01-01.

export const VYPIS_STATUSES = ['missing', 'exempt_pedagogical', 'exempt_health', 'verified'] as const;

export type VypisStatus = (typeof VYPIS_STATUSES)[number];

export const VYPIS_COMPLIANCE_STATES = ['ok', 'exempt', 'expired_for_turnus', 'missing'] as const;

export type VypisComplianceState = (typeof VYPIS_COMPLIANCE_STATES)[number];

export interface VypisCheckInput {
  readonly status: VypisStatus;
  readonly issueDate: string | null;
}

const VYPIS_VALIDITY_MONTHS = 3;

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

    return isLeap ? 29 : 28;
  }

  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * Subtract whole calendar months from an ISO date (`YYYY-MM-DD`), clamping to the target month's last day
 * (e.g. 2027-05-31 minus 3 months = 2027-02-28). Pure calendar arithmetic with no timezone drift.
 * @param isoDate anchor date in `YYYY-MM-DD`
 * @param months whole calendar months to subtract
 */
export function subtractCalendarMonths(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number) as [number, number, number];
  const totalMonths = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(day, daysInMonth(targetYear, targetMonth));

  return [
    String(targetYear).padStart(4, '0'),
    String(targetMonth).padStart(2, '0'),
    String(clampedDay).padStart(2, '0'),
  ].join('-');
}

/**
 * Earliest issue date (`YYYY-MM-DD`, inclusive) accepted for a Turnus starting on `turnusStartDate`.
 * @param turnusStartDate Turnus start date in `YYYY-MM-DD` (Europe/Prague calendar)
 */
export function vypisEarliestValidIssueDate(turnusStartDate: string): string {
  return subtractCalendarMonths(turnusStartDate, VYPIS_VALIDITY_MONTHS);
}

/**
 * Tell whether an extract issued on `issueDate` is valid for a Turnus starting on `turnusStartDate`:
 * `issueDate <= turnusStartDate` and `issueDate >= turnusStartDate - 3 calendar months`.
 * Anchored strictly to `turnusStartDate` so later KHS inspections never drift against today.
 * @param issueDate extract issue date in `YYYY-MM-DD`
 * @param turnusStartDate Turnus start date in `YYYY-MM-DD`
 */
export function isVypisValidForTurnus(issueDate: string, turnusStartDate: string): boolean {
  const earliest = vypisEarliestValidIssueDate(turnusStartDate);

  return issueDate >= earliest && issueDate <= turnusStartDate;
}

/**
 * Evaluate a Vedoucí's 2027 výpis compliance for one Turnus, anchored solely to `turnusStartDate`.
 * @param input recorded výpis status and optional issue date
 * @param turnusStartDate Turnus start date in `YYYY-MM-DD`
 */
export function vypisComplianceState(input: VypisCheckInput, turnusStartDate: string): VypisComplianceState {
  if (input.status === 'exempt_pedagogical' || input.status === 'exempt_health') {
    return 'exempt';
  }

  if (input.status === 'verified') {
    if (input.issueDate === null) {
      return 'missing';
    }

    return isVypisValidForTurnus(input.issueDate, turnusStartDate) ? 'ok' : 'expired_for_turnus';
  }

  return 'missing';
}

/**
 * Tell whether a výpis verification or exemption from another Turnus can be carried over to a Turnus
 * starting on `targetTurnusStartDate`.
 * @param source recorded výpis status and optional issue date from another Turnus
 * @param targetTurnusStartDate target Turnus start date in `YYYY-MM-DD`
 */
export function canCarryoverVypis(source: VypisCheckInput, targetTurnusStartDate: string): boolean {
  if (source.status === 'exempt_pedagogical' || source.status === 'exempt_health') {
    return true;
  }

  if (source.status === 'verified' && source.issueDate !== null) {
    return isVypisValidForTurnus(source.issueDate, targetTurnusStartDate);
  }

  return false;
}
