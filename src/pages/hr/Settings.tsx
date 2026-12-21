import { useEffect, useState } from 'react';
import { toast, toastError, useUnsaved } from '../../components/dialogs';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import NumberInput from '../../components/NumberInput';
import { formatDay } from '../../lib/dates';
import { errorMessage, loadHolidays, loadLeaveTypes, loadSettings, useLoad } from '../../lib/data';
import { downloadWorkbook, type Cell } from '../../lib/excel';
import { t, tText } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import type { CompanySettings, LeaveType, PayrollSettings } from '../../lib/types';

export default function Settings() {
  const settings = useLoad(loadSettings, []);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [payroll, setPayroll] = useState<PayrollSettings | null>(null);

  useEffect(() => {
    if (settings.data) {
      setCompany(settings.data.company);
      setPayroll(settings.data.payroll);
    }
  }, [settings.data]);

  const dirty = Boolean(settings.data && company && payroll) && JSON.stringify([company, payroll]) !== JSON.stringify([settings.data!.company, settings.data!.payroll]);
  useUnsaved(dirty);

  async function saveSettings() {
    try {
      must(await supabase.from('settings').upsert([{ key: 'company', value: company }, { key: 'payroll', value: payroll }]));
      toast(t('Settings saved'));
      settings.reload();
    } catch (err) {
      toastError(err);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Settings')}</h1>
          <p>{t('Company details, overtime rules, public holidays and leave types.')}</p>
        </div>
        <BackupButton />
      </div>
      <LoadError from={[settings]} />

      {company && payroll && (
        <div className="grid grid-2">
          <div className="card stack">
            <h2>{t('Company (shown on payslips)')}</h2>
            <label className="field">
              {t('Company name')}
              <input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} />
            </label>
            <label className="field">
              {t('UEN')}
              <input value={company.uen} onChange={(e) => setCompany({ ...company, uen: e.target.value })} />
            </label>
            <label className="field">
              {t('Address')}
              <textarea value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} />
            </label>
          </div>
          <div className="card stack">
            <h2>{t('Payroll rules')}</h2>
            <label className="check">
              <input type="checkbox" checked={payroll.ot_auto} onChange={(e) => setPayroll({ ...payroll, ot_auto: e.target.checked })} />
              {t('Work out overtime automatically from timesheets')}
            </label>
            <p className="muted small" style={{ marginTop: 4 }}>
              {payroll.ot_auto
                ? t('Hours beyond the limits below are paid as overtime. You can still change OT hours on each payslip.')
                : t('Overtime is entered by hand on each payslip. The payslip shows how much the timesheets suggest, using the limits below.')}
            </p>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <label className="field">
                {t('OT rate (× hourly basic)')}
                <NumberInput step="0.1" min="1" value={payroll.ot_multiplier} onChange={(n) => setPayroll({ ...payroll, ot_multiplier: n })} />
              </label>
              <label className="field">
                {t('Pay day')} <span className="hint">{t('(day of next month, max 7)')}</span>
                <NumberInput min="1" max="7" value={payroll.pay_day} onChange={(n) => setPayroll({ ...payroll, pay_day: n })} />
              </label>
              <label className="field">
                {t('OT after hours per day')}
                <NumberInput step="0.5" value={payroll.ot_daily_threshold} onChange={(n) => setPayroll({ ...payroll, ot_daily_threshold: n })} />
              </label>
              <label className="field">
                {t('OT after hours per week')}
                <NumberInput step="0.5" value={payroll.ot_weekly_threshold} onChange={(n) => setPayroll({ ...payroll, ot_weekly_threshold: n })} />
              </label>
            </div>
            <p className="muted small">
              {t('Employment Act defaults: OT at 1.5× for hours beyond 9 a day or 44 a week, salary paid within 7 days of the month end. CPF rates and ceilings are built in (2026 tables) and are updated in the code each January.')}
            </p>
          </div>
        </div>
      )}
      <div className="row mt mb">
        <button className="btn btn-primary" onClick={saveSettings} disabled={!dirty}>{t('Save settings')}</button>
      </div>

      <div className="grid grid-2 settings-lists">
        <HolidaysCard />
        <LeaveTypesCard />
      </div>
    </>
  );
}

function HolidaysCard() {
  const [year, setYear] = useState(new Date().getFullYear());
  const holidays = useLoad(loadHolidays, []);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const list = (holidays.data ?? []).filter((h) => h.date.startsWith(String(year)));

  async function add() {
    if (!date || !name.trim()) return setError(t('Pick a date and type the name.'));
    setError(null);
    try {
      must(await supabase.from('holidays').upsert({ date, name }));
      setDate('');
      setName('');
      holidays.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  async function remove(h: { date: string; name: string }) {
    try {
      must(await supabase.from('holidays').delete().eq('date', h.date));
      holidays.reload();
      toast(t('{name} removed', { name: tText(h.name) }), async () => {
        must(await supabase.from('holidays').upsert(h));
        holidays.reload();
      });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>{t('Public holidays')}</h2>
        <select aria-label={t('Year')} value={year} onChange={(e) => setYear(Number(e.target.value))} style={{ width: 100 }}>
          {[year - 1, year, year + 1].map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      <p className="muted small">{t("MOM publishes next year's list around June. When a holiday falls on a Sunday, add the Monday in lieu too.")}</p>
      {error && <div className="alert error" role="alert">{error}</div>}
      <table className="table">
        <tbody>
          {list.map((h) => (
            <tr key={h.date}>
              <td className="nowrap">{formatDay(h.date)}</td>
              <td>{tText(h.name)}</td>
              <td className="right"><button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={t('Remove {name}', { name: tText(h.name) })} onClick={() => remove(h)}><Icon name="trash" /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <div className="empty">{t('No holidays entered for {year}.', { year })}</div>}
      <div className="row mt" style={{ flexWrap: 'wrap' }}>
        <input type="date" aria-label={t('Date')} value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 160 }} />
        <input aria-label={t('Holiday name')} placeholder={t('Holiday name')} value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 140 }} />
        <button className="btn" onClick={add}>{t('Add')}</button>
      </div>
    </div>
  );
}

function LeaveTypesCard() {
  const types = useLoad(loadLeaveTypes, []);
  const [rows, setRows] = useState<LeaveType[]>([]);
  useUnsaved(Boolean(types.data && rows.length) && JSON.stringify(rows) !== JSON.stringify(types.data));
  useEffect(() => setRows(types.data ?? []), [types.data]);

  const set = (i: number, patch: Partial<LeaveType>) => setRows(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  const statutory = (code: string) => ['AL', 'MC', 'HOSP', 'CHILDCARE'].includes(code);

  async function save() {
    try {
      const clean = rows.filter((r) => r.code.trim() && r.name.trim()).map((r, i) => ({ ...r, code: r.code.trim().toUpperCase(), sort_order: i + 1 }));
      must(await supabase.from('leave_types').upsert(clean));
      toast(t('Leave types saved'));
      types.reload();
    } catch (err) {
      toastError(err);
    }
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>{t('Leave types')}</h2>
      </div>
      <p className="muted small">{t('Annual, medical, hospitalisation and childcare leave follow the Employee Handbook and are pro-rated automatically. For other types, "Days" is the yearly default for everyone. Types without "Track balance" are recorded but not counted.')}</p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>{t('Code')}</th><th>{t('Name')}</th><th>{t('Paid')}</th><th>{t('Track balance')}</th><th>{t('Days')}</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={{ minWidth: 110 }}>
                  <input aria-label={t('Code')} value={r.code} disabled={Boolean(types.data?.some((t) => t.code === r.code))} onChange={(e) => set(i, { code: e.target.value })} />
                </td>
                <td style={{ minWidth: 170 }}><input aria-label={t('Name')} value={r.name} onChange={(e) => set(i, { name: e.target.value })} />{tText(r.name) !== r.name && <div className="muted small">{tText(r.name)}</div>}</td>
                <td><input type="checkbox" aria-label={t('Paid')} checked={r.paid} onChange={(e) => set(i, { paid: e.target.checked })} /></td>
                <td><input type="checkbox" aria-label={t('Track balance')} checked={r.track_balance} onChange={(e) => set(i, { track_balance: e.target.checked })} /></td>
                <td style={{ minWidth: 80 }}>
                  {statutory(r.code) ? <span className="muted small">{t('Handbook')}</span> : (
                    <input type="number" min="0" step="0.5" aria-label={t('Days')} value={r.default_days ?? ''} onChange={(e) => set(i, { default_days: e.target.value === '' ? null : Number(e.target.value) })} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row mt">
        <button className="btn" onClick={() => setRows([...rows, { code: '', name: '', paid: true, track_balance: true, default_days: 0, sort_order: rows.length + 1 }])}>{t('+ Add type')}</button>
        <button className="btn btn-primary" onClick={save}>{t('Save leave types')}</button>
      </div>
    </div>
  );
}

const BACKUP_TABLES = ['employees', 'shifts', 'availability', 'leave_requests', 'leave_entitlements', 'leave_types', 'holidays', 'payroll_runs', 'payslips', 'settings'];

function BackupButton() {
  const [busy, setBusy] = useState(false);
  async function backup() {
    setBusy(true);
    try {
      const sheets = [];
      for (const t of BACKUP_TABLES) {
        const rows = must(await supabase.from(t).select('*')) as Record<string, unknown>[];
        const cols = rows.length ? Object.keys(rows[0]) : ['(empty)'];
        const cell = (v: unknown): Cell => (v == null ? null : typeof v === 'object' ? JSON.stringify(v) : (v as Cell));
        sheets.push({ name: t, rows: [cols, ...rows.map((r) => cols.map((c) => cell(r[c])))] });
      }
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadWorkbook(`Matsuya HR backup ${stamp}.xlsx`, sheets);
      toast(t('Backup downloaded'));
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  }
  return (
    <button className="btn" onClick={backup} disabled={busy} title={t('Download every table as one Excel file. Do this monthly and keep it somewhere safe.')}>
      {busy ? t('Exporting…') : t('Download full backup')}
    </button>
  );
}
