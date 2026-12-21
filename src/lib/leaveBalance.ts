import { formatDate, todayYMD } from './dates';
import { t } from './i18n';
import { annualLeave, childcareLeave, FIRST_FULL_YEAR, MAX_CARRY_FORWARD, partTimeFactor, sickLeave } from './payroll/leave';
import type { Employee, LeaveEntitlement, LeaveRequest, LeaveType } from './types';

export interface Balance {
  code: string;
  name: string;
  /** What can be taken this year: this year's entitlement plus any carried in */
  entitlement: number | null;
  /** This year's own entitlement, before anything carried in */
  own: number | null;
  /** Annual leave carried in from last year */
  carried: number;
  /** True when HR has set this year's number rather than using the calculated one */
  custom: boolean;
  /** True when HR has set the carried days by hand */
  customCarry: boolean;
  /** How the calculated number was worked out */
  how: string;
  used: number;
  pending: number;
  remaining: number | null;
}

type Person = Pick<Employee, 'start_date' | 'end_date' | 'employment_type' | 'contract_hours_per_week'> & { childcare_days?: number | null };

const hoursNote = (e: Person) => (e.employment_type === 'PT' ? ` ${t('× {hours} of 44 hours a week', { hours: e.contract_hours_per_week ?? 0 })}` : '');

/** The handbook's entitlement for a leave type and year, and how it was worked out. */
export function calculated(emp: Person, type: LeaveType, year: number): { days: number | null; how: string } {
  const factor = partTimeFactor(emp.employment_type, emp.contract_hours_per_week);
  const yearEnd = `${year}-12-31`;
  const today = todayYMD();
  const asOf = today < yearEnd ? today : yearEnd;
  if (type.code === 'AL') {
    const a = annualLeave(emp.start_date, emp.end_date, year, factor);
    if (!a.employedDays) return { days: 0, how: t('Not employed this year') };
    const rate = a.rate ? t('{n} days a year', { n: a.rate }) : t('By year of service');
    const part = a.employedDays < a.totalDays ? ` ${t('× {days} of {total} days employed', { days: a.employedDays, total: a.totalDays })}` : '';
    return { days: a.days, how: `${rate}${part}${hoursNote(emp)}${part || hoursNote(emp) ? ` = ${a.exact.toFixed(2)}` : ''}` };
  }
  if (type.code === 'MC' || type.code === 'HOSP') {
    const s = sickLeave(emp.start_date, asOf, factor);
    const days = type.code === 'MC' ? s.outpatient : s.hospitalisation;
    return { days, how: (s.months >= 6 ? t('Full entitlement') : s.months < 3 ? t('First 3 months of service') : t('{n} full month(s) of service', { n: s.months })) + hoursNote(emp) };
  }
  if (type.code === 'CHILDCARE') {
    const c = childcareLeave(Number(emp.childcare_days ?? 0), emp.start_date, emp.end_date, year, asOf, factor);
    if (!emp.childcare_days) return { days: 0, how: t('Not set for this person') };
    if (asOf < c.from) return { days: 0, how: t('Starts after 3 months of service ({date})', { date: formatDate(c.from) }) };
    const part = c.employedDays < c.totalDays ? ` ${t('× {days} of {total} days employed', { days: c.employedDays, total: c.totalDays })}` : '';
    return { days: c.days, how: `${t('{n} days a year', { n: emp.childcare_days })}${part}${hoursNote(emp)}${part ? `, ${t('at least 2')}` : ''}` };
  }
  return { days: type.default_days, how: type.default_days == null ? '' : t('Same for everyone (Settings)') };
}

/** For screens that only need the number. */
export const defaultEntitlement = (emp: Person, type: LeaveType, year: number) => calculated(emp, type, year).days;

export function computeBalances(
  emp: Employee,
  year: number,
  types: LeaveType[],
  entitlements: LeaveEntitlement[],
  requests: LeaveRequest[],
): Balance[] {
  const taken = (code: string, y: number, status: LeaveRequest['status']) =>
    requests.filter((r) => r.employee_id === emp.id && r.leave_type === code && r.status === status && r.start_date.startsWith(String(y))).reduce((a, r) => a + Number(r.days), 0);
  const row = (code: string, y: number) => entitlements.find((e) => e.employee_id === emp.id && e.year === y && e.leave_type === code);
  const own = (type: LeaveType, y: number) => {
    const set = row(type.code, y)?.days;
    return set != null ? Number(set) : calculated(emp, type, y).days;
  };
  // Unused annual leave carries over, up to 7 days, and has to be used the next year. Days taken use the carried ones first.
  const carriedInto = (type: LeaveType, y: number, depth = 0): number => {
    const set = row(type.code, y)?.carried;
    if (set != null) return Number(set);
    // Before the app, leave taken isn't recorded, so the days would be guesses.
    if (type.code !== 'AL' || depth > 2 || y - 1 < FIRST_FULL_YEAR || y - 1 < Number(emp.start_date.slice(0, 4))) return 0;
    const before = carriedInto(type, y - 1, depth + 1);
    const left = (own(type, y - 1) ?? 0) - Math.max(0, taken(type.code, y - 1, 'approved') - before);
    return Math.min(MAX_CARRY_FORWARD, Math.max(0, left));
  };

  return types
    .filter((t) => t.track_balance)
    .map((type) => {
      const r = row(type.code, year);
      const ownDays = own(type, year);
      const carried = carriedInto(type, year);
      const entitlement = ownDays == null ? null : ownDays + carried;
      let used = taken(type.code, year, 'approved');
      let pending = taken(type.code, year, 'pending');
      // Medical leave counts toward the hospitalisation total.
      if (type.code === 'HOSP') {
        used += taken('MC', year, 'approved');
        pending += taken('MC', year, 'pending');
      }
      return {
        code: type.code,
        name: type.name,
        entitlement,
        own: ownDays,
        carried,
        custom: r?.days != null,
        customCarry: r?.carried != null,
        how: calculated(emp, type, year).how,
        used,
        pending,
        remaining: entitlement == null ? null : entitlement - used,
      };
    });
}
