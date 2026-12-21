import { describe, expect, it } from 'vitest';
import { employeeWorkbook, readEmployeeRows, type EmployeeDraft } from './employeeSheet';
import { readSheets } from './excel';
import type { Employee } from './types';

const person = (over: Partial<Employee>): Employee => ({
  id: over.full_name ?? 'x', user_id: null, full_name: 'Tan Wei Ling', emp_code: 'M001', email: 'tan@example.com', phone: '0912 3456', job_title: 'Service crew', outlet: 'Tanjong Pagar', color: '#ff0000',
  employment_type: 'PT', monthly_basic: null, hourly_rate: 14, weekend_hourly_rate: 16, fixed_allowance: 0, ot_eligible: true, work_days: [0, 5, 6], contract_hours_per_week: 24.5, dob: '1995-02-28', residency: 'SC',
  pr_start_date: null, pr_scheme: 'GG', shg_fund: 'CDAC', nric_last4: '567A', start_date: '2025-01-31', end_date: null, probation_end: '2025-04-30', childcare_days: 6, active: true, ...over,
});
const team = [
  person({}),
  person({ full_name: "O'Brien & <Sons>", emp_code: '007', employment_type: 'FT', monthly_basic: 3200.5, hourly_rate: null, weekend_hourly_rate: null, fixed_allowance: 100, ot_eligible: false, work_days: [1, 2, 3, 4, 5], contract_hours_per_week: null, residency: 'PR', pr_start_date: '2026-01-15', pr_scheme: 'FG', shg_fund: 'MBMF' }),
  person({ full_name: '佐藤 健二', emp_code: null, email: null, phone: null, residency: 'FOREIGNER', shg_fund: 'NONE', dob: null, work_days: [0, 1, 2, 3, 4, 5, 6], end_date: '2026-01-31', active: false, probation_end: null, childcare_days: 0 }),
];
const draft = ({ id: _id, user_id: _u, ...d }: Employee): EmployeeDraft => ({ ...d, color: null });
const open = async (list: Employee[]) => (await readSheets(new File([(await employeeWorkbook(list)) as BlobPart], 'e.xlsx')))[0].rows;
const HEAD = ['Name', 'Start date', 'Type', 'Monthly salary', 'Hourly rate', 'DOB', 'Residency', 'PR date', 'SHG', 'Code'];
const read = (rows: unknown[][], existing: Employee[] = [], head = HEAD) => readEmployeeRows([head, ...rows], existing)!;
const ok = ['Ann Lee', '4 Nov 2026', 'Full-time', '$3,000', '', '1/2/1990', 'Singapore Citizen', '', 'CDAC (Chinese)', ''];
const change = (over: Record<number, unknown>) => ok.map((v, i) => (i in over ? over[i] : v));

describe('employee sheet', () => {
  it('exports and reads back every detail', async () => {
    const back = readEmployeeRows(await open(team), [])!;
    expect(back.rows.map((r) => r.errors)).toEqual([[], [], []]);
    const byName = (a: EmployeeDraft, b: EmployeeDraft) => (a.full_name < b.full_name ? -1 : 1);
    expect(back.rows.map((r) => r.draft).sort(byName)).toEqual(team.map(draft).sort(byName));
  });

  it('adds nobody when an export is imported unchanged', async () => {
    expect(readEmployeeRows(await open(team), team)).toEqual({ rows: [], already: expect.arrayContaining(team.map((e) => e.full_name)), changed: [], unused: [] });
  });

  it('adds only the new row, and points out edits to existing people', async () => {
    const sheet = await open(team);
    const row = sheet.findIndex((r) => r[0] === 'Tan Wei Ling');
    sheet[row][4] = 99;
    sheet.push(['New Person', 46330, 'Part-time', '', 14]);
    const r = readEmployeeRows(sheet, team)!;
    expect(r.rows.map((x) => [x.name, x.line, x.errors, x.draft.start_date, x.draft.hourly_rate])).toEqual([['New Person', 5, [], '2026-11-04', 14]]);
    expect(r.changed).toEqual(['Tan Wei Ling']);
  });

  it('writes an empty sheet when there are no employees', async () => {
    const sheet = await open([]);
    expect(sheet).toHaveLength(1);
    expect(readEmployeeRows(sheet, [])!.rows).toEqual([]);
  });

  it("reads someone's own headings, dates and amounts, and says what it didn't use", () => {
    const r = readEmployeeRows([['Staff list'], [], [...HEAD, 'Shoe size'], [...ok, 42]], [])!;
    expect(r.unused).toEqual(['Shoe size']);
    expect(r.rows[0]).toMatchObject({ line: 4, errors: [], missing: [], draft: { start_date: '2026-11-04', dob: '1990-02-01', monthly_basic: 3000, hourly_rate: null, residency: 'SC', shg_fund: 'CDAC', active: true } });
  });

  it("isn't fooled by another kind of file", () => {
    expect(readEmployeeRows([['Employee ID', 'Staff', 'Punch In Time', 'Punch Out Time'], [1, 'Tan Wei Ling', 2, 3]], [])).toBeNull();
  });

  it('explains what stops a row being added', () => {
    const problem = (over: Record<number, unknown>) => read([change(over)]).rows[0].errors;
    expect(problem({ 0: '' })).toEqual(['Name is missing']);
    expect(problem({ 1: '' })).toEqual(['Start date is missing']);
    expect(problem({ 1: '31/02/2026' })).toEqual(['Start date: "31/02/2026" not recognised']);
    expect(problem({ 2: '' })).toEqual(['Full-time / Part-time is missing']);
    expect(problem({ 2: 'Intern' })).toEqual(['Full-time / Part-time: "Intern" not recognised']);
    expect(problem({ 3: '' })).toEqual(['Monthly salary ($) is missing']);
    expect(problem({ 3: 'ask boss' })).toEqual(['Monthly salary ($): "ask boss" not recognised']);
    expect(problem({ 2: 'Part-time' })).toEqual(['Hourly rate ($) is missing']);
    expect(problem({ 5: '1/2/2030' })).toEqual(['Date of birth looks wrong']);
    expect(problem({ 6: 'Martian' })).toEqual(['Citizen / PR / Foreigner: "Martian" not recognised']);
  });

  it('adds people with CPF details missing, but says so', () => {
    expect(read([change({ 5: '', 6: 'PR', 8: '' })]).rows[0]).toMatchObject({ errors: [], missing: ['Date of birth', 'PR obtained on', 'Self-help fund (saved as none)'] });
    expect(read([change({ 5: '', 6: 'Work permit', 8: '' })]).rows[0]).toMatchObject({ errors: [], missing: [] });
    expect(read([change({ 6: '' })]).rows[0].missing).toEqual(['Citizen/PR/foreigner (saved as Singapore Citizen)']);
  });

  it('tells people apart by code, then by name', () => {
    expect(read([ok, ok]).rows.map((r) => r.errors.length)).toEqual([0, 1]);
    expect(read([change({ 9: 'A1' }), change({ 9: 'A2' })]).rows.map((r) => r.errors)).toEqual([[], []]);
    expect(read([change({ 9: 'A1' }), change({ 0: 'Bo', 9: 'a1' })]).rows[1].errors).toEqual(['Employee code a1 is also in row 2']);
    expect(read([change({ 9: 'm001' })], team).rows[0].errors).toEqual(['Employee code m001 already belongs to Tan Wei Ling']);
    expect(read([change({ 0: 'tan wei  ling' })], team).already).toEqual(['Tan Wei Ling']);
    expect(read([change({ 0: 'Tan Wei Ling', 9: 'M999' })], team).rows).toHaveLength(1);
  });

  it('understands working days however they are typed, and keeps only the end of an NRIC', () => {
    const extra = (d: string, nric = '') => read([[...ok, d, nric]], [], [...HEAD, 'Working days', 'NRIC']).rows[0];
    const typed = ['Mon-Fri', 'Fri Sat Sun', 'Tue to Sat', 'fri-mon', 'Monday, Wednesday & Friday', 'every day', ''];
    expect(typed.map((d) => extra(d).draft.work_days.join(''))).toEqual(['12345', '056', '23456', '0156', '135', '0123456', '12345']);
    expect(extra('weekdays only').errors).toHaveLength(1);
    expect(extra('', 's1234567a').draft.nric_last4).toBe('567A');
  });
});
