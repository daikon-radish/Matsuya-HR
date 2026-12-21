import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import AvailabilityEditor from '../../components/AvailabilityEditor';
import { ask, toast, useUnsaved } from '../../components/dialogs';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import NumberInput from '../../components/NumberInput';
import { todayYMD, weekdayName } from '../../lib/dates';
import { useAuth } from '../../lib/auth';
import { employeeColor, errorMessage, loadLeaveTypes, useLoad } from '../../lib/data';
import { calculated, computeBalances } from '../../lib/leaveBalance';
import { FIRST_FULL_YEAR, MAX_CARRY_FORWARD } from '../../lib/payroll/leave';
import { SHG_LABELS, type ShgFund } from '../../lib/payroll/shg';
import { bold, t, tText } from '../../lib/i18n';
import { callAdminUsers, must, supabase } from '../../lib/supabase';
import { ROLE_LABELS, type Employee, type LeaveEntitlement, type LeaveRequest, type Profile, type Role } from '../../lib/types';

type Draft = Omit<Employee, 'id' | 'user_id'>;

const BLANK: Draft = {
  emp_code: '',
  full_name: '',
  email: '',
  phone: '',
  job_title: '',
  outlet: '',
  color: null,
  employment_type: 'FT',
  monthly_basic: null,
  hourly_rate: 14,
  weekend_hourly_rate: 16,
  fixed_allowance: 0,
  ot_eligible: true,
  work_days: [1, 2, 3, 4, 5],
  contract_hours_per_week: null,
  dob: null,
  residency: 'SC',
  pr_start_date: null,
  pr_scheme: 'GG',
  shg_fund: 'NONE',
  nric_last4: '',
  start_date: todayYMD(),
  end_date: null,
  probation_end: null,
  childcare_days: 0,
  active: true,
};

export function tempPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(10));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

// Keyed by id so going from one employee (or "new") to another starts with a fresh form.
export default function EmployeeEditRoute() {
  const { id } = useParams();
  return <EmployeeEdit key={id} />;
}

/** Turns database errors HR might hit into plain English. */
function friendlyError(err: unknown): string {
  const msg = errorMessage(err);
  if (msg.includes('employees_emp_code_key')) return t('Another employee already has this employee code.');
  return msg;
}

function EmployeeEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [original, setOriginal] = useState<Draft>(BLANK);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'details' | 'login' | 'leave' | 'availability'>(() => (params.get('tab') === 'leave' ? 'leave' : 'details'));

  const load = useCallback(async () => {
    if (isNew) return;
    setLoading(true);
    const { data, error } = await supabase.from('employees').select('*').eq('id', id!).single();
    setLoadError(error ? errorMessage(error) : null);
    if (data) {
      const { id: _id, user_id, ...rest } = data as Employee;
      // Older records may not have the leave fields yet.
      const full = { ...rest, probation_end: rest.probation_end ?? null, childcare_days: Number(rest.childcare_days ?? 0) };
      setDraft(full);
      setOriginal(full);
      setUserId(user_id);
    }
    setLoading(false);
  }, [id, isNew]);
  useEffect(() => {
    load();
  }, [load]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(original);
  useUnsaved(dirty && !busy);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
  };
  const num = (v: string) => (v === '' ? null : Number(v));
  const str = (v: string) => (v.trim() === '' ? null : v);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      ...draft,
      emp_code: str(draft.emp_code ?? ''),
      email: str(draft.email ?? ''),
      nric_last4: str((draft.nric_last4 ?? '').toUpperCase()),
      monthly_basic: draft.employment_type === 'FT' ? draft.monthly_basic : null,
      hourly_rate: draft.employment_type === 'PT' ? draft.hourly_rate : null,
      weekend_hourly_rate: draft.employment_type === 'PT' ? draft.weekend_hourly_rate : null,
      pr_start_date: draft.residency === 'PR' ? draft.pr_start_date : null,
    };
    try {
      if (isNew) {
        const created = must(await supabase.from('employees').insert(payload).select('id').single()) as { id: string };
        toast(t('{name} added. Next, create their login so they can see their shifts.', { name: draft.full_name }));
        navigate(`/hr/employees/${created.id}`, { replace: true });
      } else {
        must(await supabase.from('employees').update(payload).eq('id', id!));
        setOriginal(draft);
        toast(t('Changes saved'));
      }
    } catch (err) {
      setError(friendlyError(err));
      // The message is shown above the form, which may be scrolled out of view.
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setBusy(false);
  }

  async function remove() {
    if (!(await ask(`${t('Delete {name}?', { name: original.full_name })}\n${t('All their shifts, leave and payslips are deleted too, and this can\'t be undone.')}\n${t('If they have left, set their last day and untick "Active" instead: their records stay.')}`, t('Delete employee'), { danger: true }))) return;
    try {
      if (userId) await callAdminUsers({ action: 'delete', user_id: userId });
      must(await supabase.from('employees').delete().eq('id', id!));
      navigate('/hr/employees');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (loading) return <div className="loading">{t('Loading…')}</div>;
  // Never show an empty form for someone who exists: saving it would wipe their details.
  if (loadError) return <><h1 className="mb">{t('Employees')}</h1><LoadError from={[{ error: loadError, reload: load }]} /></>;
  const isFT = draft.employment_type === 'FT';
  const otHint =
    isFT && (draft.monthly_basic ?? 0) > 2600
      ? t('Basic is above $2,600: OT is only required by law for workmen earning up to $4,500. Tick it if their contract pays OT.')
      : t('Employees earning up to $2,600 (or workmen up to $4,500) must be paid OT under the Employment Act.');

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/hr/employees" className="small">← {t('Employees')}</Link>
          <h1 style={{ marginTop: 4 }}>{isNew ? t('New employee') : original.full_name}</h1>
        </div>
      </div>

      {!isNew && (
        <div className="tabs">
          {(['details', 'login', 'leave', 'availability'] as const).map((x) => (
            <button key={x} type="button" aria-current={tab === x || undefined} className={tab === x ? 'active' : ''} onClick={() => setTab(x)}>
              {{ details: t('Details'), login: t('Login'), leave: t('Leave entitlement'), availability: t('Availability') }[x]}
            </button>
          ))}
        </div>
      )}

      {error && <div className="alert error" role="alert">{error}</div>}

      {tab === 'details' && (
        <form className="card" onSubmit={save}>
          <div className="form-grid">
            <h2 className="section-title first">{t('Personal')}</h2>
            <label className="field span-2">
              {t('Full name *')}
              <input required value={draft.full_name} onChange={(e) => set('full_name', e.target.value)} />
            </label>
            <label className="field">
              {t('Employee code')}
              <input value={draft.emp_code ?? ''} onChange={(e) => set('emp_code', e.target.value)} placeholder={t('e.g. M001')} />
            </label>
            <label className="field">
              {t('Email')}
              <input type="email" value={draft.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            </label>
            <label className="field">
              {t('Phone')}
              <input type="tel" value={draft.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
            </label>
            <label className="field">
              {t('Date of birth')} <span className="hint">{t('(sets CPF age band)')}</span>
              <input type="date" max={todayYMD()} value={draft.dob ?? ''} onChange={(e) => set('dob', e.target.value || null)} />
            </label>
            <label className="field">
              {t('NRIC/FIN (last 4 only)')}
              <input maxLength={4} value={draft.nric_last4 ?? ''} onChange={(e) => set('nric_last4', e.target.value)} placeholder={t('e.g. 567A')} />
            </label>
            <label className="field">
              {t('Calendar colour')}
              <input type="color" value={draft.color ?? (isNew ? '#2563eb' : employeeColor({ id: id!, color: null }))} onChange={(e) => set('color', e.target.value)} />
            </label>

            <h2 className="section-title">{t('Job')}</h2>
            <label className="field">
              {t('Job title')}
              <input value={draft.job_title ?? ''} onChange={(e) => set('job_title', e.target.value)} />
            </label>
            <label className="field">
              {t('Outlet / department')}
              <input value={draft.outlet ?? ''} onChange={(e) => set('outlet', e.target.value)} />
            </label>
            <label className="field">
              {t('Start date *')}
              <input type="date" required value={draft.start_date} onChange={(e) => set('start_date', e.target.value)} />
            </label>
            <label className="field">
              <span>{t('Probation ends')} <span className="hint">{t('(annual leave from then)')}</span></span>
              <input type="date" min={draft.start_date} value={draft.probation_end ?? ''} onChange={(e) => set('probation_end', e.target.value || null)} />
            </label>
            <label className="field">
              {t('Last day')} <span className="hint">{t('(if leaving)')}</span>
              <input type="date" min={draft.start_date} value={draft.end_date ?? ''} onChange={(e) => set('end_date', e.target.value || null)} />
            </label>
            <label className="check" style={{ alignSelf: 'end', paddingBottom: 8 }}>
              <input type="checkbox" checked={draft.active} onChange={(e) => set('active', e.target.checked)} /> {t('Active (included in roster and payroll)')}
            </label>

            <h2 className="section-title">{t('Pay')}</h2>
            <label className="field">
              {t('Employment type')}
              <select
                value={draft.employment_type}
                onChange={(e) => set('employment_type', e.target.value as 'FT' | 'PT')}
              >
                <option value="FT">{t('Full-time (monthly salary)')}</option>
                <option value="PT">{t('Part-time (hourly)')}</option>
              </select>
            </label>
            {isFT ? (
              <label className="field">
                {t('Monthly basic salary ($) *')}
                <input type="number" inputMode="decimal" required min="1" step="0.01" value={draft.monthly_basic ?? ''} onChange={(e) => set('monthly_basic', num(e.target.value))} />
              </label>
            ) : (
              <>
                <label className="field">
                  {t('Hourly rate, weekdays ($) *')}
                  <input type="number" inputMode="decimal" required min="1" step="0.01" value={draft.hourly_rate ?? ''} onChange={(e) => set('hourly_rate', num(e.target.value))} />
                </label>
                <label className="field">
                  {t('Hourly rate, Sat & Sun ($)')}
                  <input type="number" min="0" step="0.01" placeholder={t('same as weekdays')} value={draft.weekend_hourly_rate ?? ''}
                    onChange={(e) => set('weekend_hourly_rate', num(e.target.value))} />
                </label>
              </>
            )}
            <label className="field">
              {t('Fixed monthly allowance ($)')}
              <NumberInput min="0" step="0.01" value={draft.fixed_allowance} onChange={(n) => set('fixed_allowance', n)} />
            </label>
            <div className="span-2">
              <div className="field" style={{ marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 550, color: 'var(--muted)' }}>{t('Normal working days')}</span>
              </div>
              <div className="row">
                {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                  <label key={d} className="check">
                    <input
                      type="checkbox"
                      checked={draft.work_days.includes(d)}
                      onChange={(e) => set('work_days', e.target.checked ? [...draft.work_days, d].sort() : draft.work_days.filter((x) => x !== d))}
                    />
                    {weekdayName(d)}
                  </label>
                ))}
              </div>
              <div className="muted small">{t('Used for leave days, unpaid-leave deductions and rest-day pay.')}</div>
            </div>
            {!isFT && (
              <label className="field">
                {t('Contract hours per week')}
                <input type="number" min="0" step="0.5" value={draft.contract_hours_per_week ?? ''} onChange={(e) => set('contract_hours_per_week', num(e.target.value))} />
                <span className="hint">{t('Pro-rates leave and leave pay')}</span>
              </label>
            )}
            <div className="span-3">
              <label className="check">
                <input type="checkbox" checked={draft.ot_eligible} onChange={(e) => set('ot_eligible', e.target.checked)} /> {t('Paid overtime (1.5×)')}
              </label>
              <div className="muted small">{otHint}</div>
            </div>

            <h2 className="section-title">{t('Leave')}</h2>
            <label className="field">
              {t('Childcare leave per year')}
              <select value={draft.childcare_days} onChange={(e) => set('childcare_days', Number(e.target.value))}>
                <option value={0}>{t('None')}</option>
                <option value={6}>{t('6 days: Singapore Citizen child under 12')}</option>
                <option value={2}>{t('2 days: child under 7, not a citizen')}</option>
              </select>
            </label>
            <p className="muted small span-2" style={{ alignSelf: 'end' }}>{t('Annual, medical and hospitalisation leave follow the Employee Handbook and are pro-rated automatically. Change any of them on the Leave entitlement tab.')}</p>

            <h2 className="section-title">{t('CPF')}</h2>
            <label className="field">
              {t('Residency')}
              <select value={draft.residency} onChange={(e) => set('residency', e.target.value as Draft['residency'])}>
                <option value="SC">{t('Singapore Citizen')}</option>
                <option value="PR">{t('Permanent Resident')}</option>
                <option value="FOREIGNER">{t('Foreigner (no CPF)')}</option>
              </select>
            </label>
            {draft.residency === 'PR' && (
              <>
                <label className="field">
                  {t('PR obtained on')}
                  <input type="date" value={draft.pr_start_date ?? ''} onChange={(e) => set('pr_start_date', e.target.value || null)} />
                </label>
                <label className="field">
                  {t('PR CPF rates (first 2 years)')}
                  <select value={draft.pr_scheme} onChange={(e) => set('pr_scheme', e.target.value as Draft['pr_scheme'])}>
                    <option value="GG">{t('Graduated (default)')}</option>
                    <option value="FG">{t('Full employer, graduated employee')}</option>
                    <option value="FF">{t('Full rates (joint application)')}</option>
                  </select>
                </label>
              </>
            )}
            <label className="field">
              {t('Self-help group fund')}
              <select value={draft.shg_fund} onChange={(e) => set('shg_fund', e.target.value as ShgFund)}>
                {(Object.keys(SHG_LABELS) as ShgFund[]).map((k) => (
                  <option key={k} value={k}>{tText(SHG_LABELS[k])}</option>
                ))}
              </select>
            </label>
          </div>
          <div className={dirty || isNew ? 'action-bar' : 'row mt'}>
            {(dirty || isNew) && <span className="muted">{isNew ? t('* must be filled in') : t("You've made changes that aren't saved yet.")}</span>}
            <span className="row">
              {dirty && !isNew && <button type="button" className="btn" onClick={() => setDraft(original)}>{t('Undo changes')}</button>}
              <button className="btn btn-primary" disabled={busy || (!dirty && !isNew)}>{busy ? t('Saving…') : isNew ? t('Create employee') : t('Save changes')}</button>
            </span>
          </div>
        </form>
      )}
      {tab === 'details' && !isNew && (
        <div className="danger-zone">
          <span className="muted">{t('Only for someone added by mistake. For people who leave, set a last day.')}</span>
          <button type="button" className="btn btn-danger" onClick={remove}><Icon name="trash" /> {t('Delete employee')}</button>
        </div>
      )}

      {tab === 'login' && !isNew && (
        <LoginCard employeeId={id!} email={draft.email ?? ''} userId={userId} onChange={setUserId} />
      )}
      {tab === 'leave' && !isNew && <EntitlementCard employee={{ ...draft, id: id!, user_id: userId }} />}
      {tab === 'availability' && !isNew && (
        <div className="card">
          <AvailabilityEditor employeeId={id!} />
        </div>
      )}
    </>
  );
}

function LoginCard({ employeeId, email: initialEmail, userId, onChange }: { employeeId: string; email: string; userId: string | null; onChange: (id: string | null) => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState(tempPassword());
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [unlinked, setUnlinked] = useState<Profile[]>([]);
  const [linkTo, setLinkTo] = useState('');
  const auth = useAuth();
  const isMe = userId != null && userId === auth.session?.user.id;

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      // Logins not yet attached to any employee, e.g. the HR account created in the Supabase dashboard
      Promise.all([supabase.from('profiles').select('*'), supabase.from('employees').select('user_id').not('user_id', 'is', null)]).then(([p, e]) => {
        const taken = new Set((e.data ?? []).map((x: { user_id: string }) => x.user_id));
        setUnlinked(((p.data ?? []) as Profile[]).filter((x) => !taken.has(x.id)));
      });
      return;
    }
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle().then(({ data }) => setProfile(data as Profile));
  }, [userId]);

  const link = () =>
    run(async () => {
      const p = unlinked.find((x) => x.id === linkTo);
      if (!p) return;
      must(await supabase.from('employees').update({ user_id: p.id, email: p.email }).eq('id', employeeId));
      onChange(p.id);
      setShown(null);
      // Linking your own login adds the "Me" pages to the menu straight away.
      if (p.id === auth.session?.user.id) await auth.refresh();
    });

  // Unlinking keeps the login (e.g. HR's own) but detaches it from this employee record.
  const unlink = () =>
    run(async () => {
      if (!(await ask(t('Detach this login from the employee record? The login itself is kept.'), t('Detach')))) return;
      must(await supabase.from('employees').update({ user_id: null }).eq('id', employeeId));
      onChange(null);
      if (isMe) await auth.refresh();
    });

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  const create = () =>
    run(async () => {
      const res = await callAdminUsers({ action: 'create', employee_id: employeeId, email: email.trim(), password });
      setShown(t('Login created. Give {email} this temporary password: {password}', { email: email.trim(), password }));
      onChange(res.user_id as string);
    });

  const reset = () =>
    run(async () => {
      const pw = tempPassword();
      await callAdminUsers({ action: 'reset_password', user_id: userId!, password: pw });
      setShown(t('Password reset. New temporary password: {password}', { password: pw }));
    });

  const removeLogin = () =>
    run(async () => {
      if (!(await ask(t('Remove this login? Their records stay; they just can no longer sign in.'), t('Remove login'), { danger: true }))) return;
      await callAdminUsers({ action: 'delete', user_id: userId! });
      onChange(null);
      setShown(null);
    });

  const setRole = (role: Role) =>
    run(async () => {
      if (role === 'hr' && !(await ask(t("Give HR access? They will see everyone's pay and personal details, and can run payroll."), t('Give HR access')))) return;
      must(await supabase.from('profiles').update({ role }).eq('id', userId!));
      setProfile((p) => (p ? { ...p, role } : p));
      toast(t('Access changed'));
    });

  return (
    <div className="card stack" style={{ maxWidth: 560 }}>
      {error && <div className="alert error" role="alert">{error}</div>}
      {shown && (
        <div className="alert ok" role="status">
          {shown}
          <div className="small">{t("They'll be asked to choose their own password the first time they sign in.")}</div>
        </div>
      )}
      {userId ? (
        <>
          <p>
            {bold(t('Signs in as **{email}**', { email: profile?.email ?? initialEmail }))}
            {profile && <span className={`badge ${profile.role === 'employee' ? '' : 'info'}`} style={{ marginLeft: 8 }}>{tText(ROLE_LABELS[profile.role])}</span>}
          </p>
          {/* Changing your own access or removing your login would lock you out, so those need another HR user. */}
          {!isMe && profile && (
            <label className="field">
              {t('Access')}
              <select value={profile.role} onChange={(e) => setRole(e.target.value as Role)} disabled={busy}>
                <option value="employee">{t('Employee: own shifts, leave and payslips')}</option>
                <option value="manager">{t('Restaurant manager: also roster, daily clock-ins and timesheets')}</option>
                <option value="hr">{t('HR: everything, including pay')}</option>
              </select>
            </label>
          )}
          <div className="row">
            <button className="btn" onClick={reset} disabled={busy}>{t('Reset password')}</button>
            <button className="btn" onClick={unlink} disabled={busy}>{t('Detach')}</button>
            {!isMe && <button className="btn btn-danger" onClick={removeLogin} disabled={busy}>{t('Remove login')}</button>}
          </div>
          {isMe && <p className="muted small">{t('This is your own login. Another HR user can change its access or remove it.')}</p>}
        </>
      ) : (
        <>
          <p className="muted">{t('Create a login so this employee can see their shifts, set availability, apply for leave and download payslips.')}</p>
          <label className="field">
            {t('Email')}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field">
            {t('Temporary password')}
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn" onClick={() => setPassword(tempPassword())}>{t('New')}</button>
            </div>
          </label>
          <div>
            <button className="btn btn-primary" onClick={create} disabled={busy || !email || password.length < 8}>
              {t('Create login')}
            </button>
          </div>
          {unlinked.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <p className="muted small">{t('Or link a login that already exists (e.g. your own HR login, so you get payslips too):')}</p>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <select aria-label={t('Choose a login…')} value={linkTo} onChange={(e) => setLinkTo(e.target.value)}>
                  <option value="">{t('Choose a login…')}</option>
                  {unlinked.map((p) => <option key={p.id} value={p.id}>{p.email}{p.role === 'employee' ? '' : ` (${tText(ROLE_LABELS[p.role])})`}</option>)}
                </select>
                <button className="btn" onClick={link} disabled={busy || !linkTo}>{t('Link')}</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EntitlementCard({ employee }: { employee: Employee }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const types = useLoad(loadLeaveTypes, []);
  // Two years back as well, for annual leave carried forward.
  const data = useLoad(async () => {
    const [e, r] = await Promise.all([
      supabase.from('leave_entitlements').select('*').eq('employee_id', employee.id).gte('year', year - 2).lte('year', year),
      supabase.from('leave_requests').select('*').eq('employee_id', employee.id).gte('start_date', `${year - 2}-01-01`).lte('start_date', `${year}-12-31`),
    ]);
    return { rows: must(e) as LeaveEntitlement[], requests: must(r) as LeaveRequest[] };
  }, [employee.id, year]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [carry, setCarry] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const tracked = (types.data ?? []).filter((x) => x.track_balance);
  const thisYear = (data.data?.rows ?? []).filter((r) => r.year === year);
  const start = JSON.stringify([Object.fromEntries(thisYear.filter((r) => r.days != null).map((r) => [r.leave_type, String(r.days)])), String(thisYear.find((r) => r.leave_type === 'AL')?.carried ?? '')]);
  useUnsaved(Boolean(data.data) && JSON.stringify([Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '')), carry]) !== start);

  useEffect(() => {
    const [v, c] = JSON.parse(start) as [Record<string, string>, string];
    setValues(v);
    setCarry(c);
  }, [start]);

  // What the numbers would be with the boxes as they are now, before saving
  const preview = useMemo(() => {
    if (!data.data) return [];
    const rows = data.data.rows.filter((r) => r.year !== year);
    for (const x of tracked) {
      const v = values[x.code];
      const c = x.code === 'AL' ? carry : '';
      if ((v ?? '') !== '' || c !== '') rows.push({ id: x.code, employee_id: employee.id, year, leave_type: x.code, days: (v ?? '') === '' ? null : Number(v), carried: c === '' ? null : Number(c) });
    }
    return computeBalances(employee, year, tracked, rows, data.data.requests);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data, values, carry, employee, year, types.data]);

  async function save() {
    setMsg(null);
    setBusy(true);
    try {
      for (const x of tracked) {
        const v = values[x.code] ?? '';
        const c = x.code === 'AL' ? carry : '';
        const key = { employee_id: employee.id, year, leave_type: x.code };
        if (v === '' && c === '') must(await supabase.from('leave_entitlements').delete().match(key));
        else must(await supabase.from('leave_entitlements').upsert({ ...key, days: v === '' ? null : Number(v), ...(x.code === 'AL' ? { carried: c === '' ? null : Number(c) } : {}) }, { onConflict: 'employee_id,year,leave_type' }));
      }
      toast(t('Leave entitlement saved'));
      data.reload();
    } catch (err) {
      setMsg(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <div className="card" style={{ maxWidth: 860 }}>
      <div className="card-head">
        <h2>{t('Leave entitlement')}</h2>
        <select aria-label={t('Year')} value={year} onChange={(e) => setYear(Number(e.target.value))} style={{ width: 110 }}>
          {[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      <p className="muted">{t('Worked out from the Employee Handbook and pro-rated for the days they are employed. To change a number, type it in the box; clear the box to go back to the calculated one.')}</p>
      <LoadError from={[data, types]} />
      <div className="table-wrap">
        <table className="table stack-table">
          <thead>
            <tr><th>{t('Leave type')}</th><th>{t('Calculated')}</th><th style={{ width: 120 }}>{t('Set by hand')}</th><th className="num">{t('Total')}</th><th className="num">{t('Taken')}</th><th className="num">{t('Left')}</th></tr>
          </thead>
          <tbody>
            {tracked.map((x) => {
              const b = preview.find((y) => y.code === x.code);
              const calc = calculated(employee, x, year);
              return (
                <Fragment key={x.code}>
                  <tr>
                    <td className="lead"><strong>{tText(x.name)}</strong></td>
                    <td data-label={t('Calculated')}><span><strong>{calc.days ?? '—'}</strong>{calc.how && <span className="block muted small">{calc.how}</span>}</span></td>
                    <td data-label={t('Set by hand')}>
                      <input type="number" min="0" step="0.5" inputMode="decimal" aria-label={t('{leave}: set by hand', { leave: tText(x.name) })} placeholder={calc.days == null ? '' : String(calc.days)} value={values[x.code] ?? ''}
                        onChange={(e) => setValues((v) => ({ ...v, [x.code]: e.target.value }))} />
                    </td>
                    <td className="num" data-label={t('Total')}><strong>{b?.entitlement ?? '—'}</strong></td>
                    <td className="num" data-label={t('Taken')}>{b?.used ?? 0}{b?.pending ? <span className="block small muted">{t('{n} day(s) pending', { n: b.pending })}</span> : null}</td>
                    <td className="num" data-label={t('Left')}><strong className={b?.remaining != null && b.remaining < 0 ? 'short' : ''}>{b?.remaining ?? '—'}</strong></td>
                  </tr>
                  {x.code === 'AL' && (
                    <tr className="sub">
                      <td className="lead">{t('Carried from {year}', { year: year - 1 })}</td>
                      <td data-label={t('Calculated')}><span className="muted small">{t('Unused annual leave, up to {n} days, to be used by 31 Dec {year}', { n: MAX_CARRY_FORWARD, year })}</span></td>
                      <td data-label={t('Set by hand')}>
                        <input type="number" min="0" max={MAX_CARRY_FORWARD} step="0.5" inputMode="decimal" aria-label={t('Carried from {year}', { year: year - 1 })} placeholder={String(b && !b.customCarry ? b.carried : '')} value={carry} onChange={(e) => setCarry(e.target.value)} />
                      </td>
                      <td className="num" data-label={t('Total')}>{b ? `+${b.carried}` : ''}</td>
                      <td /><td />
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small mt">{year - 1 < FIRST_FULL_YEAR ? t('Leave taken in {year} before this app was used isn\'t recorded, so type in the days carried from {year} by hand.', { year: year - 1 }) : t('Worked out from last year\'s leave in the app. Type a number to change it.')}</p>
      <div className="row mt">
        <button className="btn btn-primary" onClick={save} disabled={busy || !data.data}>{busy ? t('Saving…') : t('Save entitlement')}</button>
        {msg && <span className="badge danger" role="alert">{msg}</span>}
      </div>
    </div>
  );
}
