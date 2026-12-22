// The employee Excel sheet: export everyone, change details or add new people at the bottom, import.
// Importing adds new people and updates changed details of people already in the app; nobody is deleted.
// An empty cell leaves the app's value as it is.
// The sheet is in English; messages about it follow the app's language.
import { formatDate, parseYMD, toYMD, todayYMD, WEEKDAY_SHORT, yearsBetween } from './dates';
import { parseDateCell } from './excel';
import { formWorkbook, type FormCell, type FormColumn } from './excelForm';
import { t } from './i18n';
import { SHG_LABELS, type ShgFund } from './payroll/shg';
import type { Employee } from './types';

export type EmployeeDraft = Omit<Employee, 'id' | 'user_id'>;
type Field = Exclude<keyof EmployeeDraft, 'color'>;

/** [saved value, dropdown text, other spellings we accept] */
type Choice = [string, string, RegExp];
const TYPES: Choice[] = [['FT', 'Full-time', /^(ft|full)/], ['PT', 'Part-time', /^(pt|part)/]];
const RESIDENCY: Choice[] = [
  ['SC', 'Singapore Citizen', /^(sc|sg|citizen|singaporean)$/],
  ['PR', 'Permanent Resident', /^(s?pr|singapore pr)$/],
  ['FOREIGNER', 'Foreigner (no CPF)', /foreign|pass|permit|^(wp|sp|ep)$/],
];
const PR_RATES: Choice[] = [['GG', 'Graduated (default)', /^(gg|graduated)/], ['FG', 'Full employer / graduated employee', /^(fg|full employer)/], ['FF', 'Full rates (joint application)', /^(ff|full rates)/]];
const FUNDS: Choice[] = (Object.keys(SHG_LABELS) as ShgFund[]).map((k) => [k, SHG_LABELS[k], k === 'NONE' ? /^(none|no|nil|opted out|-)$/ : new RegExp(`^${k.toLowerCase()}`)]);
const CHILDCARE: Choice[] = [['0', 'None', /^(none|no|nil|0|-)$/], ['6', '6 days', /^6/], ['2', '2 days', /^2/]];
const YES_NO: Choice[] = [['yes', 'Yes', /^(y|true|1)$/], ['no', 'No', /^(n|false|0)$/]];

interface Column extends Omit<FormColumn, 'choices' | 'colour'> {
  field: Field;
  need: 'must' | 'cpf' | 'optional';
  options?: Choice[];
  /** Other headings this column might have in someone's own list */
  also?: string[];
}

const COLUMNS: Column[] = [
  { field: 'full_name', header: 'Name *', need: 'must', kind: 'text', width: 26, tip: 'Full name, as on the payslip.', also: ['full name', 'employee name', 'staff name', 'employee', 'staff'] },
  { field: 'start_date', header: 'Start date *', need: 'must', kind: 'date', width: 13, tip: 'First day of work.', also: ['date joined', 'join date', 'joined', 'date of joining', 'commencement date'] },
  { field: 'employment_type', header: 'Full-time / Part-time *', need: 'must', kind: 'text', width: 14, options: TYPES, tip: 'Full-time is paid monthly. Part-time is paid by the hour.', also: ['type', 'employment type', 'ft/pt'] },
  { field: 'monthly_basic', header: 'Monthly salary ($) * full-time', need: 'must', kind: 'money', width: 16, tip: 'Full-timers only: basic salary a month, before CPF.', also: ['monthly salary', 'monthly basic', 'basic salary', 'salary', 'basic'] },
  { field: 'hourly_rate', header: 'Hourly rate ($) * part-time', need: 'must', kind: 'money', width: 16, tip: 'Part-timers only: rate for Monday to Friday.', also: ['hourly rate', 'rate'] },
  { field: 'weekend_hourly_rate', header: 'Sat/Sun hourly rate ($)', need: 'optional', kind: 'money', width: 14, tip: 'Part-timers only. Leave blank if it is the same as weekdays.', also: ['sat/sun hourly rate', 'weekend rate', 'weekend hourly rate'] },
  { field: 'dob', header: 'Date of birth', need: 'cpf', kind: 'date', width: 13, tip: 'Sets the CPF rate, which changes with age.', also: ['dob', 'birth date', 'birthday', 'd.o.b.', 'd.o.b'] },
  { field: 'residency', header: 'Citizen / PR / Foreigner', need: 'cpf', kind: 'text', width: 20, options: RESIDENCY, tip: 'Decides whether CPF is paid. Foreigner means any work pass.', also: ['residency', 'citizenship', 'residential status', 'pass type'] },
  { field: 'pr_start_date', header: 'PR since', need: 'cpf', kind: 'date', width: 13, tip: 'PRs only: the date they became a PR. CPF rates are lower for the first 2 years.', also: ['pr date', 'pr start date', 'pr obtained on'] },
  { field: 'pr_scheme', header: 'PR CPF rates', need: 'cpf', kind: 'text', width: 20, options: PR_RATES, tip: 'PRs in their first 2 years only. Leave blank for the usual graduated rates.' },
  { field: 'shg_fund', header: 'Self-help fund', need: 'cpf', kind: 'text', width: 18, options: FUNDS, tip: 'The fund deducted from their pay with CPF.', also: ['shg fund', 'shg', 'fund', 'self-help group fund'] },
  { field: 'emp_code', header: 'Employee code', need: 'optional', kind: 'text', width: 11, tip: 'e.g. M001. Each person needs a different one.', also: ['code', 'employee id', 'staff id', 'id', 'employee no', 'employee no.', 'staff no', 'staff no.'] },
  { field: 'job_title', header: 'Job title', need: 'optional', kind: 'text', width: 18, tip: 'e.g. Service crew', also: ['position', 'designation', 'role', 'title'] },
  { field: 'outlet', header: 'Outlet', need: 'optional', kind: 'text', width: 16, tip: 'Outlet or department.', also: ['department', 'outlet / department', 'branch', 'location'] },
  { field: 'email', header: 'Email', need: 'optional', kind: 'text', width: 26, tip: 'Used if you give them a login later.', also: ['email address', 'e-mail'] },
  { field: 'phone', header: 'Phone', need: 'optional', kind: 'text', width: 13, tip: 'Mobile number.', also: ['mobile', 'contact', 'contact number', 'contact no', 'contact no.', 'phone number', 'hp', 'handphone', 'mobile number'] },
  { field: 'nric_last4', header: 'NRIC/FIN (last 4 only)', need: 'optional', kind: 'text', width: 12, tip: 'Only the last 4 characters, e.g. 567A. The app never keeps the full number.', also: ['nric', 'fin', 'nric/fin', 'nric (last 4)', 'nric / fin', 'nric no', 'nric no.'] },
  { field: 'fixed_allowance', header: 'Fixed monthly allowance ($)', need: 'optional', kind: 'money', width: 15, tip: 'Paid every month on top of salary. Leave blank for none.', also: ['fixed allowance', 'allowance'] },
  { field: 'work_days', header: 'Normal working days', need: 'optional', kind: 'text', width: 18, open: true, tip: 'Pick one, or type the days, e.g. Fri Sat Sun. Blank means Mon-Fri.', also: ['working days', 'work days'] },
  { field: 'contract_hours_per_week', header: 'Contract hours per week', need: 'optional', kind: 'number', width: 16, tip: 'Part-timers only. Needed to work out their leave and leave pay.', also: ['contract hours', 'hours per week'] },
  { field: 'probation_end', header: 'Probation ends', need: 'optional', kind: 'date', width: 13, tip: 'Annual leave can be taken from this date. Blank means 3 months after starting.', also: ['probation end', 'confirmation date', 'confirmed on', 'end of probation'] },
  { field: 'childcare_days', header: 'Childcare leave per year', need: 'optional', kind: 'text', width: 14, options: CHILDCARE, tip: '6 days for a Singapore Citizen child under 12. 2 days for a child under 7 who is not a citizen. Blank means none.', also: ['childcare leave', 'childcare'] },
  { field: 'ot_eligible', header: 'Paid overtime', need: 'optional', kind: 'text', width: 10, options: YES_NO, tip: 'Blank means Yes.', also: ['ot eligible', 'ot', 'overtime'] },
  { field: 'end_date', header: 'Last day', need: 'optional', kind: 'date', width: 13, tip: 'Only for someone who is leaving or has left.', also: ['end date', 'last working day', 'resignation date'] },
  { field: 'active', header: 'Active', need: 'optional', kind: 'text', width: 8, options: YES_NO, tip: 'No means they have left. Blank means Yes.' },
];
const COLOUR = { must: 'red', cpf: 'amber', optional: 'grey' } as const;
const DAY_SETS: [string, number[]][] = [['Mon-Fri', [1, 2, 3, 4, 5]], ['Mon-Sat', [1, 2, 3, 4, 5, 6]], ['Every day', [0, 1, 2, 3, 4, 5, 6]], ['Sat Sun', [0, 6]]];

// ---- Export ----

const serial = (d: string | null) => (d ? Math.round(parseYMD(d).getTime() / 86400000) + 25569 : null);
const days = (wd: number[]) => DAY_SETS.find(([, set]) => set.join() === [...wd].sort().join())?.[0] ?? [1, 2, 3, 4, 5, 6, 0].filter((d) => wd.includes(d)).map((d) => WEEKDAY_SHORT[d]).join(' ');

function cellFor(c: Column, e: EmployeeDraft): FormCell {
  const v = e[c.field];
  if ((c.field === 'pr_scheme' || c.field === 'pr_start_date') && e.residency !== 'PR') return null;
  if (c.field === 'work_days') return days(e.work_days);
  if (c.options) return c.options.find(([value]) => value === (typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v ?? '')))?.[1] ?? null;
  if (c.kind === 'date') return serial(v as string | null);
  if (c.kind === 'text') return (v as string | null) || null;
  return v == null || (c.field === 'fixed_allowance' && !Number(v)) ? null : Number(v);
}

const NEED_TEXT = { must: 'Must be filled in', cpf: 'Needed for correct CPF', optional: 'Optional' };

export function employeeWorkbook(employees: EmployeeDraft[]): Promise<Uint8Array> {
  const list = [...employees].sort((a, b) => Number(b.active) - Number(a.active) || a.full_name.localeCompare(b.full_name));
  return formWorkbook({
    name: 'Employees',
    columns: COLUMNS.map((c) => ({ ...c, colour: COLOUR[c.need], choices: c.field === 'work_days' ? DAY_SETS.map(([name]) => name) : c.options?.map(([, text]) => text) })),
    rows: list.map((e) => COLUMNS.map((c) => cellFor(c, e))),
    guideName: 'How to fill in',
    guide: [
      ['How to add or change employees'],
      ['1', '', 'To change someone, edit their row. To add someone, use the next empty row. Click a cell to see a tip or a dropdown.'],
      ['2', '', 'Red columns must be filled in. Orange ones are needed for correct CPF. Grey ones are optional.'],
      ['3', '', 'Save the file, then in the app go to Employees and click Import from Excel. You see who will be added and every change before anything is saved.'],
      [''],
      ['Good to know', '', 'Export a fresh sheet each time: an old one still has old details, and importing it would change them back.'],
      ['', '', 'An empty cell leaves what is in the app as it is. To clear a detail, or to rename someone, do it in the app. Deleting a row does nothing: for someone who left, fill in Last day and set Active to No.'],
      ['', '', 'This file holds pay and personal details, so keep it somewhere private.'],
      [''],
      ['Column', 'Needed?', 'What to enter'],
      ...COLUMNS.map((c) => [c.header, NEED_TEXT[c.need], c.tip + (c.options ? ` Choices: ${c.options.map(([, text]) => text).join(', ')}.` : '')]),
    ],
  });
}

// ---- Import ----

/** A detail as people read it, for showing what changes. */
function shown(c: Column, e: EmployeeDraft): string {
  const v = cellFor(c, e);
  if (v == null || v === '') return '—';
  if (c.kind === 'date') return formatDate(e[c.field] as string);
  if (c.kind === 'money') return `$${Number(v).toFixed(2)}`;
  return String(v);
}

/** Details that payroll or CPF will get wrong without, for someone already saved or about to be. */
export function missingDetails(e: EmployeeDraft): string[] {
  const out: string[] = [];
  if (e.employment_type === 'FT' ? !e.monthly_basic : !e.hourly_rate) out.push(t('Pay'));
  if (e.residency !== 'FOREIGNER' && !e.dob) out.push(t('Date of birth'));
  if (e.residency === 'PR' && !e.pr_start_date) out.push(t('PR obtained on'));
  return out;
}

export interface ImportRow {
  /** Row number in Excel */
  line: number;
  name: string;
  /** Null if it wasn't given or recognised */
  type: 'FT' | 'PT' | null;
  draft: EmployeeDraft;
  /** Reasons this person can't be added */
  errors: string[];
  /** Added, but worth fixing before payroll */
  missing: string[];
}

export interface Change {
  /** Column heading in the sheet */
  column: string;
  from: string;
  to: string;
}

export interface ImportUpdate {
  /** Row number in Excel */
  line: number;
  id: string;
  name: string;
  changes: Change[];
  /** Only the changed details */
  patch: Partial<EmployeeDraft>;
  /** The whole record once changed */
  after: Employee;
  /** Reasons the changes can't be saved */
  errors: string[];
  /** Saved, but worth fixing before payroll */
  missing: string[];
}

export interface ImportResult {
  /** New people */
  rows: ImportRow[];
  /** People already in the app whose row is different */
  updates: ImportUpdate[];
  /** People already in the app with nothing changed */
  already: string[];
  /** Headings that aren't one of ours, so nothing in them is used */
  unused: string[];
}

const plain = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const headingKey = (v: unknown) => plain(v).toLowerCase().replace(/\*|\(\$\)/g, '').replace(/\s+/g, ' ').trim();
const nameKey = (s: string) => plain(s).toLowerCase();

function readDays(text: string): number[] | null {
  const s = text.toLowerCase();
  const set = DAY_SETS.find(([name]) => name.toLowerCase() === s);
  if (set) return set[1];
  if (/^(daily|all|7 days)/.test(s)) return DAY_SETS[2][1];
  const day = (w: string) => WEEKDAY_SHORT.findIndex((d) => w.startsWith(d.toLowerCase()));
  const found = new Set<number>();
  for (const part of s.replace(/\s*(-|–|\bto\b)\s*/g, '-').split(/[\s,;/&+]+|\band\b/).filter(Boolean)) {
    const ends = part.split('-').map(day);
    if (ends.length > 2 || ends.includes(-1)) return null;
    for (let d = ends[0]; ; d = (d + 1) % 7) {
      found.add(d);
      if (d === ends[ends.length - 1]) break;
    }
  }
  return [...found].sort();
}

/** Rows of the sheet (as raw cells) → who to add. Returns null if it isn't an employee list. */
export function readEmployeeRows(sheet: unknown[][], existing: Employee[]): ImportResult | null {
  const columnFor = (h: unknown) => COLUMNS.find((c) => headingKey(c.header) === headingKey(h) || c.also?.includes(headingKey(h)));
  // The headings are normally row 1, but someone's own list may have a title above them.
  // Names alone aren't enough: the time clock's file has those too.
  const top = sheet.slice(0, 10).findIndex((r) => {
    const found = r.map(columnFor);
    return found.some((c) => c?.field === 'full_name') && found.some((c) => c?.need === 'must' && c.field !== 'full_name');
  });
  if (top < 0) return null;
  const at = new Map<Field, number>();
  const unused: string[] = [];
  sheet[top].forEach((h, i) => {
    const c = columnFor(h);
    if (c && !at.has(c.field)) at.set(c.field, i);
    else if (plain(h)) unused.push(plain(h));
  });

  const result: ImportResult = { rows: [], updates: [], already: [], unused };
  const updated = new Map<string, number>();
  const codes = new Map<string, number>();
  const names = new Map<string, { line: number; code: string | null }[]>();
  const today = todayYMD();

  sheet.slice(top + 1).forEach((r, i) => {
    const raw = (f: Field) => (at.has(f) ? r[at.get(f)!] : '');
    const text = (f: Field) => plain(raw(f)) || null;
    if (![...at.keys()].some((f) => text(f))) return;
    const line = top + i + 2;
    const errors: string[] = [];
    const missing: string[] = [];
    const label = (f: Field) => COLUMNS.find((c) => c.field === f)!.header.replace(/ ?\*.*/, '');
    const bad = (f: Field) => errors.push(t('{column}: "{value}" not recognised', { column: label(f), value: text(f)! }));

    const date = (f: Field) => {
      if (!text(f)) return null;
      const d = parseDateCell(raw(f));
      if (d && toYMD(parseYMD(d)) === d && d > '1920-01-01' && d < '2100-01-01') return d;
      bad(f);
      return null;
    };
    const number = (f: Field) => {
      if (!text(f)) return null;
      const n = Number(text(f)!.replace(/^(s?\$|sgd)\s*/i, '').replace(/,/g, ''));
      if (Number.isFinite(n) && n >= 0) return n;
      bad(f);
      return null;
    };
    const choice = <T extends string>(f: Field) => {
      const s = text(f)?.toLowerCase();
      if (!s) return null;
      const found = COLUMNS.find((c) => c.field === f)!.options!.find(([, shown, other]) => shown.toLowerCase() === s || other.test(s));
      if (!found) bad(f);
      return (found?.[0] as T) ?? null;
    };

    const name = text('full_name') ?? '';
    const code = text('emp_code');
    const type = choice<'FT' | 'PT'>('employment_type');
    const residency = choice<Employee['residency']>('residency');
    const fund = choice<ShgFund>('shg_fund');
    const end = date('end_date');
    const workDays = text('work_days') ? readDays(text('work_days')!) : [1, 2, 3, 4, 5];
    if (!workDays) bad('work_days');
    const active = choice<'yes' | 'no'>('active');
    const pay = { monthly: number('monthly_basic'), hourly: number('hourly_rate'), weekend: number('weekend_hourly_rate') };
    const draft: EmployeeDraft = {
      full_name: name,
      emp_code: code,
      email: text('email'),
      phone: text('phone'),
      job_title: text('job_title'),
      outlet: text('outlet'),
      color: null,
      employment_type: type ?? 'FT',
      monthly_basic: type === 'FT' ? pay.monthly : null,
      hourly_rate: type === 'PT' ? pay.hourly : null,
      weekend_hourly_rate: type === 'PT' ? pay.weekend : null,
      fixed_allowance: number('fixed_allowance') ?? 0,
      ot_eligible: choice<'yes' | 'no'>('ot_eligible') !== 'no',
      work_days: workDays ?? [1, 2, 3, 4, 5],
      contract_hours_per_week: number('contract_hours_per_week'),
      dob: date('dob'),
      residency: residency ?? 'SC',
      pr_start_date: date('pr_start_date'),
      pr_scheme: choice<Employee['pr_scheme']>('pr_scheme') ?? 'GG',
      shg_fund: fund ?? 'NONE',
      nric_last4: text('nric_last4')?.toUpperCase().slice(-4) ?? null,
      start_date: date('start_date') ?? '',
      end_date: end,
      probation_end: date('probation_end'),
      childcare_days: Number(choice<string>('childcare_days') ?? 0),
      active: active ? active === 'yes' : !end || end >= today,
    };
    if (draft.residency !== 'PR') Object.assign(draft, { pr_start_date: null, pr_scheme: 'GG' });

    // Already in the app? By code, or by name when there aren't two different codes to tell them apart.
    const same = (a: string | null, b: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
    const byCode = existing.find((e) => same(e.emp_code, code));
    const byName = existing.find((e) => nameKey(e.full_name) === nameKey(name) && (!e.emp_code || !code || same(e.emp_code, code)));
    const known = byCode && nameKey(byCode.full_name) !== nameKey(name) ? undefined : byCode ?? byName;
    if (known) {
      // What the row says, read against this person: an empty cell keeps the app's value.
      const kind = type ?? known.employment_type;
      const next: EmployeeDraft = {
        ...draft,
        employment_type: kind,
        monthly_basic: kind === 'FT' ? pay.monthly : null,
        hourly_rate: kind === 'PT' ? pay.hourly : null,
        weekend_hourly_rate: kind === 'PT' ? pay.weekend : null,
        residency: residency ?? known.residency,
      };
      const patch: Partial<EmployeeDraft> = {};
      const changes: Change[] = [];
      for (const c of COLUMNS) {
        if (c.field === 'full_name' || !text(c.field)) continue;
        if (next[c.field] == null && known[c.field] != null) continue; // e.g. a salary typed for a part-timer
        if (String(cellFor(c, known) ?? '') === String(cellFor(c, next) ?? '')) continue;
        Object.assign(patch, { [c.field]: next[c.field] });
        changes.push({ column: label(c.field), from: shown(c, known), to: shown(c, next) });
      }
      // Switching between full-time and part-time changes how they are paid.
      if (patch.employment_type) {
        Object.assign(patch, kind === 'FT' ? { hourly_rate: null, weekend_hourly_rate: null } : { monthly_basic: null });
        if (kind === 'FT' && !(patch.monthly_basic ?? known.monthly_basic)) errors.push(t('{column} is missing', { column: label('monthly_basic') }));
        if (kind === 'PT' && !(patch.hourly_rate ?? known.hourly_rate)) errors.push(t('{column} is missing', { column: label('hourly_rate') }));
      }
      if (patch.residency && patch.residency !== 'PR') Object.assign(patch, { pr_start_date: null, pr_scheme: 'GG' });
      const after = { ...known, ...patch };
      if ((patch.dob || patch.start_date) && after.dob) {
        const age = yearsBetween(after.dob, after.start_date);
        if (age < 13 || age > 90) errors.push(t('Date of birth looks wrong'));
      }
      if (after.end_date && after.end_date < after.start_date) errors.push(t('Last day is before the start date'));
      if (patch.email && !/^\S+@\S+\.\S+$/.test(patch.email)) bad('email');
      if (updated.has(known.id)) errors.push(t('{name} is also in row {line}', { name: known.full_name, line: updated.get(known.id)! }));
      updated.set(known.id, line);
      if (!changes.length && !errors.length) result.already.push(known.full_name);
      else result.updates.push({ line, id: known.id, name: known.full_name, changes, patch, after, errors, missing: missingDetails(after) });
      return;
    }

    if (!name) errors.push(t('{column} is missing', { column: label('full_name') }));
    if (!text('start_date')) errors.push(t('{column} is missing', { column: label('start_date') }));
    if (!text('employment_type')) errors.push(t('{column} is missing', { column: label('employment_type') }));
    if (type === 'FT' && !pay.monthly && !errors.some((x) => x.startsWith(label('monthly_basic')))) errors.push(t('{column} is missing', { column: label('monthly_basic') }));
    if (type === 'PT' && !pay.hourly && !errors.some((x) => x.startsWith(label('hourly_rate')))) errors.push(t('{column} is missing', { column: label('hourly_rate') }));
    if (byCode) errors.push(t('Employee code {code} already belongs to {name}', { code: code!, name: byCode.full_name }));
    if (code && codes.has(code.toLowerCase())) errors.push(t('Employee code {code} is also in row {line}', { code, line: codes.get(code.toLowerCase())! }));
    const twin = name && names.get(nameKey(name))?.find((x) => !x.code || !code || same(x.code, code));
    if (twin) errors.push(t('Same name as row {line}. If they are two people, give each an employee code.', { line: twin.line }));
    if (draft.dob && draft.start_date) {
      const age = yearsBetween(draft.dob, draft.start_date);
      if (age < 13 || age > 90) errors.push(t('Date of birth looks wrong'));
    }
    if (end && draft.start_date && end < draft.start_date) errors.push(t('Last day is before the start date'));
    if (draft.email && !/^\S+@\S+\.\S+$/.test(draft.email)) bad('email');
    if (code) codes.set(code.toLowerCase(), line);
    if (name) names.set(nameKey(name), [...(names.get(nameKey(name)) ?? []), { line, code }]);

    missing.push(...missingDetails(draft).filter((x) => x !== t('Pay')));
    if (!text('residency')) missing.push(t('Citizen/PR/foreigner (saved as Singapore Citizen)'));
    if (!text('shg_fund') && draft.residency !== 'FOREIGNER') missing.push(t('Self-help fund (saved as none)'));
    result.rows.push({ line, name, type, draft, errors, missing });
  });
  return result;
}
