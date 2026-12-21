import { describe, expect, it } from 'vitest';
import { ageBand, computeCpf, type CpfInput } from './cpf';
import { annualLeave, childcareLeave, countLeaveDays, partTimeFactor, sickLeave } from './leave';
import { calculatePayslip, type PayrollInput } from './pay';
import { sdl, shgContribution } from './shg';
import { DEFAULT_PAYROLL_SETTINGS, type Employee, type LeaveRequest, type LeaveType, type Shift } from '../types';

const cpf = (p: Partial<CpfInput>) =>
  computeCpf({ residency: 'SC', prStart: null, prScheme: 'GG', dob: '1996-01-01', year: 2026, month: 10, ow: 0, aw: 0, ...p });

describe('CPF (2026 rates)', () => {
  it('SC aged 55 and below, $3,000', () => {
    expect(cpf({ ow: 3000 })).toMatchObject({ total: 1110, employee: 600, employer: 510 });
  });
  it('rounds total to nearest dollar and drops cents on the employee share', () => {
    // 37% × 2345.67 = 867.90 → 868; 20% × 2345.67 = 469.13 → 469
    expect(cpf({ ow: 2345.67 })).toMatchObject({ total: 868, employee: 469, employer: 399 });
  });
  it('caps OW at $8,000', () => {
    expect(cpf({ ow: 10000 })).toMatchObject({ owSubject: 8000, total: 2960, employee: 1600, employer: 1360 });
  });
  it('wage bands: ≤$50, ≤$500, ≤$750', () => {
    expect(cpf({ ow: 40 }).total).toBe(0);
    expect(cpf({ ow: 400 })).toMatchObject({ total: 68, employee: 0 });
    // 17% × 600 + 0.6 × 100 = 162; employee 60
    expect(cpf({ ow: 600 })).toMatchObject({ total: 162, employee: 60, employer: 102 });
  });
  it('senior worker rates', () => {
    expect(cpf({ ow: 3000, dob: '1969-05-10' })).toMatchObject({ ageBand: '55to60', total: 1020, employee: 540 });
    expect(cpf({ ow: 3000, dob: '1964-05-10' })).toMatchObject({ ageBand: '60to65', total: 750, employee: 375 });
    expect(cpf({ ow: 3000, dob: '1950-05-10' })).toMatchObject({ ageBand: 'gt70', total: 375, employee: 150 });
  });
  it('age band changes the month after the birthday', () => {
    expect(ageBand('1971-10-15', 2026, 10)).toBe('le55');
    expect(ageBand('1971-10-15', 2026, 11)).toBe('55to60');
    expect(ageBand('1971-09-30', 2026, 10)).toBe('55to60');
  });
  it('PR graduated rates by year of PR status', () => {
    expect(cpf({ residency: 'PR', prStart: '2026-03-01', ow: 3000 })).toMatchObject({ scheme: 'PR1_GG', total: 270, employee: 150 });
    expect(cpf({ residency: 'PR', prStart: '2025-03-01', ow: 3000 })).toMatchObject({ scheme: 'PR2_GG', total: 720, employee: 450 });
    expect(cpf({ residency: 'PR', prStart: '2024-03-01', ow: 3000 })).toMatchObject({ scheme: 'FULL', total: 1110 });
    expect(cpf({ residency: 'PR', prStart: '2026-03-01', prScheme: 'FG', ow: 3000 })).toMatchObject({ scheme: 'PR1_FG', total: 660, employee: 150 });
  });
  it('foreigners pay no CPF', () => {
    expect(cpf({ residency: 'FOREIGNER', ow: 5000 })).toMatchObject({ total: 0, employee: 0 });
  });
  it('additional wages within and above the AW ceiling', () => {
    expect(cpf({ ow: 5000, aw: 10000, ytdOwSubject: 45000 })).toMatchObject({ awSubject: 10000, total: 5550, employee: 3000 });
    expect(cpf({ month: 12, ow: 8000, aw: 20000, ytdOwSubject: 88000 })).toMatchObject({ awSubject: 6000 });
  });
});

describe('SHG and SDL', () => {
  it('fund tables', () => {
    expect(shgContribution('CDAC', 3000)).toBe(1);
    expect(shgContribution('MBMF', 2500)).toBe(6.5);
    expect(shgContribution('SINDA', 800)).toBe(1);
    expect(shgContribution('ECF', 12000)).toBe(20);
    expect(shgContribution('NONE', 3000)).toBe(0);
  });
  it('SDL min $2, max $11.25', () => {
    expect(sdl(500)).toBe(2);
    expect(sdl(3000)).toBe(7.5);
    expect(sdl(10000)).toBe(11.25);
  });
});

describe('Leave', () => {
  it('annual leave follows the handbook: 14 days, +1 a year to 20, pro-rated by days employed', () => {
    expect(annualLeave('2026-12-01', null, 2026).days).toBe(1); // 14 × 31/365 = 1.19
    expect(annualLeave('2026-07-02', null, 2026).days).toBe(7); // 14 × 183/365 = 7.02
    expect(annualLeave('2026-01-01', null, 2026).days).toBe(14);
    expect(annualLeave('2025-01-01', null, 2026).days).toBe(15); // 2nd year of service all year
    expect(annualLeave('2025-07-01', null, 2026).days).toBe(15); // 14 until 30 Jun, 15 after: 14.5 → 15
    expect(annualLeave('2010-03-01', null, 2026).days).toBe(20);
    expect(annualLeave('2019-01-01', null, 2026, partTimeFactor('PT', 22)).days).toBe(10); // 20 × 22/44
    expect(annualLeave('2020-01-01', '2026-03-31', 2026).days).toBe(5); // leaving: 20 × 90/365 = 4.9
    expect(annualLeave('2027-01-01', null, 2026).days).toBe(0);
  });

  it('medical and hospitalisation leave by months of service, including the first 3 months', () => {
    expect(sickLeave('2026-12-01', '2026-12-21')).toEqual({ months: 0, outpatient: 3, hospitalisation: 10 });
    expect(sickLeave('2026-06-01', '2026-09-01')).toMatchObject({ outpatient: 5, hospitalisation: 15 });
    expect(sickLeave('2026-06-01', '2026-11-01')).toMatchObject({ outpatient: 11, hospitalisation: 45 });
    expect(sickLeave('2026-06-01', '2027-01-01')).toMatchObject({ outpatient: 14, hospitalisation: 60 });
    expect(sickLeave('2027-01-01', '2026-12-21')).toMatchObject({ outpatient: 0, hospitalisation: 0 });
  });

  it('childcare leave starts after 3 months, is pro-rated, and is at least 2 days', () => {
    expect(childcareLeave(6, '2020-01-01', null, 2026, '2026-12-21').days).toBe(6);
    expect(childcareLeave(6, '2026-12-01', null, 2026, '2026-12-21').days).toBe(0); // not 3 months yet
    expect(childcareLeave(6, '2026-03-01', null, 2026, '2026-12-21').days).toBe(5); // 6 × 306/365 = 5.03
    expect(childcareLeave(6, '2026-09-01', null, 2026, '2026-12-21').days).toBe(2); // 6 × 122/365 = 2.0
    expect(childcareLeave(2, '2026-08-01', null, 2026, '2026-12-21').days).toBe(2); // 0.84, at least 2
    expect(childcareLeave(0, '2020-01-01', null, 2026, '2026-12-21').days).toBe(0);
  });

  it('counts working days, skipping rest days and public holidays', () => {
    const monFri = [1, 2, 3, 4, 5];
    expect(countLeaveDays('2026-10-19', '2026-10-25', false, monFri, new Set())).toBe(5);
    expect(countLeaveDays('2026-10-19', '2026-10-25', false, monFri, new Set(['2026-10-21']))).toBe(4);
    expect(countLeaveDays('2026-10-19', '2026-10-19', true, monFri, new Set())).toBe(0.5);
  });
});

const baseEmployee: Employee = {
  id: 'e1',
  emp_code: 'M001',
  full_name: 'Test Person',
  email: null,
  phone: null,
  job_title: null,
  outlet: null,
  color: null,
  employment_type: 'FT',
  monthly_basic: 3000,
  hourly_rate: null,
  weekend_hourly_rate: null,
  fixed_allowance: 0,
  ot_eligible: false,
  work_days: [1, 2, 3, 4, 5],
  contract_hours_per_week: null,
  dob: '1996-01-01',
  residency: 'SC',
  pr_start_date: null,
  pr_scheme: 'GG',
  shg_fund: 'NONE',
  nric_last4: null,
  start_date: '2025-01-01',
  end_date: null,
  probation_end: null,
  childcare_days: 0,
  active: true,
  user_id: null,
};

const leaveTypes: LeaveType[] = [
  { code: 'AL', name: 'Annual', paid: true, default_days: null, track_balance: true, sort_order: 1 },
  { code: 'UNPAID', name: 'Unpaid', paid: false, default_days: null, track_balance: false, sort_order: 9 },
];

let shiftId = 0;
const shift = (date: string, start: string, end: string, breakMinutes = 60): Shift => ({
  id: `s${shiftId++}`,
  employee_id: 'e1',
  date,
  start_time: start,
  end_time: end,
  break_minutes: breakMinutes,
  actual_start: null,
  actual_end: null,
  actual_break_minutes: null,
  status: 'worked',
  day_type: 'auto',
  note: null,
});

const leave = (type: string, start: string, end: string): LeaveRequest => ({
  id: 'l1',
  employee_id: 'e1',
  leave_type: type,
  start_date: start,
  end_date: end,
  half_day: false,
  days: 0,
  reason: null,
  attachment_path: null,
  status: 'approved',
  hr_note: null,
  created_at: '',
});

const run = (p: Omit<Partial<PayrollInput>, 'employee'> & { employee?: Partial<Employee> }) =>
  calculatePayslip({
    year: 2026,
    month: 10,
    shifts: [],
    leaves: [],
    leaveTypes,
    holidays: new Set(['2026-12-25']),
    // Most tests check the OT calculation itself, so they switch it on; see "manual overtime" for the default.
    settings: { ...DEFAULT_PAYROLL_SETTINGS, ot_auto: true },
    ...p,
    employee: { ...baseEmployee, ...p.employee },
  });

describe('Payslip', () => {
  it('full-timer, full month', () => {
    const r = run({});
    expect(r.workingDays).toBe(22); // Oct 2026, Mon–Fri
    expect(r.grossWages).toBe(3000);
    expect(r.cpf).toMatchObject({ employee: 600, employer: 510 });
    expect(r.net).toBe(2400);
  });
  it('SHG deduction', () => {
    expect(run({ employee: { shg_fund: 'CDAC' } }).net).toBe(2399);
  });
  it('unpaid leave reduces wages before CPF', () => {
    const r = run({ leaves: [leave('UNPAID', '2026-10-19', '2026-10-20')] });
    expect(r.unpaidDays).toBe(2);
    expect(r.deductions.find((d) => d.code === 'UNPAID')?.amount).toBe(272.73);
    expect(r.ow).toBe(2727.27);
    expect(r.cpf).toMatchObject({ total: 1009, employee: 545 });
    expect(r.net).toBe(2182.27);
  });
  it('paid leave does not reduce a full-timer’s pay', () => {
    expect(run({ leaves: [leave('AL', '2026-10-19', '2026-10-20')] }).net).toBe(2400);
  });
  it('incomplete month for a new joiner', () => {
    const r = run({ employee: { start_date: '2026-10-15' } });
    expect(r.deductions.find((d) => d.code === 'INCOMPLETE')?.amount).toBe(1363.64);
    expect(r.ow).toBe(1636.36);
  });
  it('full-timer OT at 1.5 × (12 × basic) / (52 × 44)', () => {
    const r = run({ employee: { monthly_basic: 2000, ot_eligible: true }, shifts: [shift('2026-10-21', '09:00', '20:00')] });
    expect(r.hours.ot).toBe(1);
    expect(r.earnings.find((e) => e.code === 'OT')?.amount).toBe(15.73);
  });
  it('full-timer rest day work at the employer’s request', () => {
    const r = run({ employee: { monthly_basic: 2600, ot_eligible: true }, shifts: [shift('2026-10-24', '10:00', '19:00')] });
    // 8h on a Saturday is more than half a normal day: two days' pay (2 × 2600 × 12 / 260 = 240) and no OT (normal day is 8.8h)
    expect(r.earnings.find((e) => e.code === 'REST')?.amount).toBe(240);
    expect(r.hours.ot).toBe(0);
  });
  it('warns about rostered shifts not yet confirmed as worked', () => {
    const r = run({ shifts: [{ ...shift('2026-10-21', '09:00', '18:00'), status: 'scheduled' }] });
    expect(r.warnings.some((w) => w.startsWith('1 shift(s) not yet confirmed'))).toBe(true);
  });
  it('full-timer short rest day shift gets one day’s pay', () => {
    const r = run({ employee: { monthly_basic: 2600, ot_eligible: true }, shifts: [shift('2026-10-24', '10:00', '14:00', 0)] });
    expect(r.earnings.find((e) => e.code === 'REST')?.amount).toBe(120);
  });
  const pt: Partial<Employee> = { employment_type: 'PT', monthly_basic: null, hourly_rate: 14, ot_eligible: true, contract_hours_per_week: 28, work_days: [1, 3, 5, 6] };
  it('pays clocked hours to the minute, with the gaps between punches unpaid', () => {
    // Punches 08:56–13:24 and 14:03–15:10 (from the time clock): 5 h 35 m worked, 39 m unpaid break
    const clocked = { ...shift('2026-11-04', '10:00', '15:00', 60), actual_start: '08:56', actual_end: '15:10', actual_break_minutes: 39 };
    const r = run({ month: 11, employee: pt, shifts: [clocked] });
    expect(r.hours.worked).toBe(5.58);
    expect(r.earnings.find((e) => e.code === 'BASIC')?.amount).toBe(78.17); // 335 min × $14 ÷ 60, rounded only at the end
  });
  it('part-timer hourly wages, employer-only CPF under $500', () => {
    const shifts = ['2026-10-05', '2026-10-07', '2026-10-09', '2026-10-10'].map((d) => shift(d, '10:00', '18:00'));
    const r = run({ employee: pt, shifts });
    expect(r.hours.worked).toBe(28);
    expect(r.grossWages).toBe(392);
    expect(r.cpf).toMatchObject({ total: 67, employee: 0, employer: 67 });
    expect(r.net).toBe(392);
  });
  it('part-timer daily OT over 9 hours', () => {
    const r = run({ employee: pt, shifts: [shift('2026-10-05', '10:00', '22:00')] });
    expect(r.hours.ot).toBe(2);
    expect(r.earnings.find((e) => e.code === 'BASIC')?.amount).toBe(126);
    expect(r.earnings.find((e) => e.code === 'OT')?.amount).toBe(42);
  });
  it('part-timer public holiday extra pay', () => {
    const r = run({ month: 12, employee: pt, shifts: [shift('2026-12-25', '10:00', '18:00')] });
    expect(r.earnings.find((e) => e.code === 'PH')?.amount).toBe(98);
  });
  const ptWeekend: Partial<Employee> = { ...pt, weekend_hourly_rate: 16, work_days: [0, 1, 2, 3, 4, 5, 6] };
  it('part-timer weekend rate, including overtime on a weekend day', () => {
    // Sun 1 Nov 11:00–22:00 with a 1h break: 10h, of which 1h is over the 9h daily limit
    const r = run({ month: 11, employee: ptWeekend, shifts: [shift('2026-11-01', '11:00', '22:00')] });
    expect(r.earnings.find((e) => e.code === 'BASIC')).toBeUndefined();
    expect(r.earnings.find((e) => e.code === 'WEEKEND')?.amount).toBe(144);
    expect(r.earnings.find((e) => e.code === 'OT')?.amount).toBe(24);
    expect(r.grossWages).toBe(168);
  });
  it('part-timer weekday and weekend hours on separate lines', () => {
    const r = run({ employee: ptWeekend, shifts: [shift('2026-10-05', '10:00', '18:00'), shift('2026-10-10', '10:00', '18:00')] });
    expect(r.earnings.find((e) => e.code === 'BASIC')?.amount).toBe(98);
    expect(r.earnings.find((e) => e.code === 'WEEKEND')?.amount).toBe(112);
  });
  it('weekly overtime falls on the day that passes 44 hours', () => {
    // Mon–Thu 9h each (36h), then Sat 9h: the 45th hour is on Saturday
    const days = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-10'];
    const r = run({ employee: ptWeekend, shifts: days.map((d) => shift(d, '09:00', '19:00')) });
    expect(r.hours.ot).toBe(1);
    expect(r.earnings.find((e) => e.code === 'BASIC')?.amount).toBe(504);
    expect(r.earnings.find((e) => e.code === 'WEEKEND')?.amount).toBe(128);
    expect(r.earnings.find((e) => e.code === 'OT')?.amount).toBe(24);
  });
  describe('manual overtime (the default)', () => {
    const manual = { settings: DEFAULT_PAYROLL_SETTINGS, month: 11, employee: ptWeekend, shifts: [shift('2026-11-01', '11:00', '22:00')] };
    it('pays every hour at the normal rate until HR keys OT, but still suggests it', () => {
      const r = run(manual);
      expect(r.hours.ot).toBe(0);
      expect(r.hours.otSuggested).toBe(1);
      expect(r.earnings.find((e) => e.code === 'WEEKEND')?.amount).toBe(160);
      expect(r.earnings.find((e) => e.code === 'OT')).toBeUndefined();
    });
    it('keyed OT hours come out of the worked hours, at the weekend rate where keyed', () => {
      const r = run({ ...manual, overrides: { otHours: 2, otWeekendHours: 2 } });
      expect(r.earnings.find((e) => e.code === 'WEEKEND')?.amount).toBe(128);
      expect(r.earnings.find((e) => e.code === 'OT')?.amount).toBe(48);
    });
    it('full-timer OT keyed by hand', () => {
      const r = run({ settings: DEFAULT_PAYROLL_SETTINGS, employee: { monthly_basic: 2000, ot_eligible: true }, overrides: { otHours: 1 } });
      expect(r.earnings.find((e) => e.code === 'OT')?.amount).toBe(15.73);
    });
  });
  it('overrides: bonus as AW, reimbursement outside CPF, switched-off lines', () => {
    const r = run({
      overrides: {
        extraEarnings: [
          { label: 'Bonus', amount: 1000, wageType: 'AW' },
          { label: 'Transport claim', amount: 50, wageType: 'NONE' },
        ],
        extraDeductions: [{ label: 'Salary advance', amount: 100 }],
      },
    });
    expect(r.aw).toBe(1000);
    expect(r.grossWages).toBe(4000);
    expect(r.cpf).toMatchObject({ total: 1480, employee: 800 });
    expect(r.net).toBe(3000 + 1000 + 50 - 800 - 100);
    const noPh = run({ month: 12, employee: pt, shifts: [shift('2026-12-25', '10:00', '18:00')], overrides: { disabled: ['PH'] } });
    expect(noPh.earnings.find((e) => e.code === 'PH')).toBeUndefined();
  });
});
