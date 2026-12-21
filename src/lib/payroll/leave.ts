// Leave entitlements from the Matsuya Employee Handbook (effective 2 Dec 2026), which is more generous than the
// Employment Act minimums. HR can still set any number by hand for a person and year.
import { addMonths, eachDay, monthsBetween, parseYMD, weekday, yearsBetween, type YMD } from '../dates';

/** MOM rounding for pro-rated leave: under half a day is dropped, half a day or more counts as one day. */
export function roundLeave(days: number): number {
  return Math.floor(days + 0.5);
}

/** Part-timers get leave pro-rated by their weekly hours against a 44-hour full-time week. */
export function partTimeFactor(employmentType: 'FT' | 'PT', contractHoursPerWeek: number | null): number {
  if (employmentType === 'FT') return 1;
  return Math.min(1, Math.max(0, (contractHoursPerWeek ?? 0) / 44));
}

/** Annual leave a year by year of service: 14 in the 1st, one more each year, 20 from the 7th. */
export const ANNUAL_LEAVE_BY_YEAR = [14, 15, 16, 17, 18, 19, 20];
/** Unused annual leave that may be carried into the next year, to be used by the end of it */
export const MAX_CARRY_FORWARD = 7;
/** The first year whose leave is all recorded in the app. Days carried out of earlier years are entered by hand. */
export const FIRST_FULL_YEAR = 2027;

const daysInYear = (year: number) => (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365);

/** The days of a calendar year someone is employed: from their start (or 1 Jan) to their last day (or 31 Dec). */
export function employedIn(start: YMD, end: YMD | null, year: number): YMD[] {
  const from = start > `${year}-01-01` ? start : `${year}-01-01`;
  const to = end && end < `${year}-12-31` ? end : `${year}-12-31`;
  return from > to ? [] : eachDay(from, to);
}

export interface Pro {
  days: number;
  /** Before rounding */
  exact: number;
  employedDays: number;
  totalDays: number;
  /** The yearly rate, when it was the same all year */
  rate: number | null;
}

/**
 * Annual leave for a calendar year. Each day employed earns 1/365 of the rate for the year of service it falls in,
 * so a part year (joining, leaving) is pro-rated by calendar days and a work anniversary mid-year is counted fairly.
 */
export function annualLeave(start: YMD, end: YMD | null, year: number, factor = 1): Pro {
  const days = employedIn(start, end, year);
  const rates = days.map((d) => ANNUAL_LEAVE_BY_YEAR[Math.min(yearsBetween(start, d), ANNUAL_LEAVE_BY_YEAR.length - 1)]);
  const exact = (rates.reduce((a, r) => a + r, 0) / daysInYear(year)) * factor;
  return { days: roundLeave(exact), exact, employedDays: days.length, totalDays: daysInYear(year), rate: new Set(rates).size === 1 ? rates[0] : null };
}

/** Paid medical and hospitalisation leave by full months of service. Hospitalisation includes the medical leave. */
const SICK_BY_MONTH: [number, number, number][] = [
  // [months of service, medical, hospitalisation]
  [0, 3, 10],
  [3, 5, 15],
  [4, 8, 30],
  [5, 11, 45],
  [6, 14, 60],
];

export function sickLeave(start: YMD, asOf: YMD, factor = 1): { months: number; outpatient: number; hospitalisation: number } {
  if (asOf < start) return { months: 0, outpatient: 0, hospitalisation: 0 };
  const months = monthsBetween(start, asOf);
  const [, out, hosp] = [...SICK_BY_MONTH].reverse().find(([m]) => months >= m)!;
  return { months, outpatient: roundLeave(out * factor), hospitalisation: roundLeave(hosp * factor) };
}

/**
 * Childcare leave (extended childcare included): 6 days for a Singapore Citizen child, 2 otherwise, set per employee.
 * Starts after 3 months of service, pro-rated for a part year but never under 2 days.
 */
export function childcareLeave(perYear: number, start: YMD, end: YMD | null, year: number, asOf: YMD, factor = 1): Pro & { from: YMD } {
  const from = addMonths(start, 3);
  const employed = employedIn(start, end, year).length;
  const exact = (perYear * employed * factor) / daysInYear(year);
  const days = !perYear || asOf < from || !employed ? 0 : Math.min(perYear, Math.max(2, roundLeave(exact)));
  return { days, exact, employedDays: employed, totalDays: daysInYear(year), rate: perYear, from };
}

export function hasThreeMonthsService(startDate: YMD, asOf: YMD): boolean {
  return monthsBetween(startDate, asOf) >= 3;
}

/** When someone may start taking annual leave: the end of probation, or 3 months in if it isn't recorded. */
export const annualLeaveFrom = (e: { start_date: YMD; probation_end?: YMD | null }) => e.probation_end || addMonths(e.start_date, 3);

/** Working days in a leave request: the employee's work days, excluding public holidays. */
export function countLeaveDays(start: YMD, end: YMD, halfDay: boolean, workDays: number[], holidays: Set<YMD>): number {
  if (end < start) return 0;
  const days = eachDay(start, end).filter((d) => workDays.includes(weekday(d)) && !holidays.has(d)).length;
  if (halfDay && start === end) return days ? 0.5 : 0;
  return days;
}

export { parseYMD };
