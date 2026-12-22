import { useRef, useState } from 'react';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import { Link, useNavigate } from 'react-router-dom';
import EmployeeImport from '../../components/EmployeeImport';
import { formatDate, todayYMD } from '../../lib/dates';
import { employeeColor, errorMessage, fmtMoney, loadEmployees, useLoad } from '../../lib/data';
import { t } from '../../lib/i18n';
import { employeeWorkbook, missingDetails, readEmployeeRows, type ImportResult } from '../../lib/employeeSheet';
import { readSheets } from '../../lib/excel';
import { downloadFile } from '../../lib/excelForm';
import type { Employee } from '../../lib/types';

export function payLabel(e: Pick<Employee, 'employment_type' | 'monthly_basic' | 'hourly_rate' | 'weekend_hourly_rate'>): string {
  if (e.employment_type === 'FT') return t('{amount}/mth', { amount: fmtMoney(e.monthly_basic) });
  const weekend = e.weekend_hourly_rate != null && e.weekend_hourly_rate !== e.hourly_rate ? t(' ({amount} Sat/Sun)', { amount: fmtMoney(e.weekend_hourly_rate) }) : '';
  return t('{amount}/hr', { amount: fmtMoney(e.hourly_rate) }) + weekend;
}

export default function Employees() {
  const navigate = useNavigate();
  const [showInactive, setShowInactive] = useState(false);
  const { data, error, loading, reload } = useLoad(() => loadEmployees(), []);
  const [preview, setPreview] = useState<{ file: string; result: ImportResult } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const current = (data ?? []).filter((e) => showInactive || e.active);
  const incomplete = current.filter((e) => e.active && missingDetails(e).length > 0);
  // Any order, any part: "ling tan", "M012" and "crew" all find someone.
  const list = (onlyMissing && incomplete.length ? incomplete : current).filter((e) => words.every((w) => [e.full_name, e.emp_code, e.job_title, e.outlet].join(' ').toLowerCase().includes(w)));

  async function exportExcel() {
    downloadFile(`Matsuya employees ${todayYMD()}.xlsx`, await employeeWorkbook(data ?? []));
  }

  async function onFile(file: File) {
    setProblem(null);
    setDone(null);
    try {
      const sheets = await readSheets(file);
      const result = sheets.map((x) => readEmployeeRows(x.rows, data ?? [])).find(Boolean);
      if (!result) throw new Error(t("This doesn't look like an employee list. Use Export to Excel to get the right sheet."));
      setPreview({ file: file.name, result });
    } catch (err) {
      setProblem(t("Couldn't read that file: {error}", { error: errorMessage(err) }));
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Employees')}</h1>
          <p>{t('Staff records, pay details and logins.')}</p>
        </div>
        <div className="row">
          <button className="btn" onClick={exportExcel} disabled={!data} title={t('Everyone in one sheet, with dropdowns. Change details, or add new people at the bottom, then import it.')}>{t('Export to Excel')}</button>
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={!data} title={t('Adds new people and saves changed details. You see everything before it is saved.')}>{t('Import from Excel')}</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
          <Link className="btn btn-primary" to="/hr/employees/new"><Icon name="plus" /> {t('Add employee')}</Link>
        </div>
      </div>
      {problem && <div className="alert error" role="alert">{problem}</div>}
      {done && <div className="alert ok" role="status">{done}</div>}
      <div className="card">
        <div className="card-head">
          <h2>{t(showInactive ? '{n} employees' : '{n} active employees', { n: current.length })}</h2>
          <div className="row">
            <span className="search"><Icon name="search" /><input type="search" aria-label={t('Search by name, code, job or outlet')} placeholder={t('Search')} value={search} onChange={(e) => setSearch(e.target.value)} /></span>
            {incomplete.length > 0 && <label className="check"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> {t('Details missing')} ({incomplete.length})</label>}
            <label className="check"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> {t('Show former staff')}</label>
          </div>
        </div>
        <LoadError from={[{ error, reload }]} />
        {loading ? (
          <div className="loading">{t('Loading…')}</div>
        ) : error ? null : list.length === 0 && current.length ? (
          <div className="empty">{t('Nobody matches "{text}".', { text: search })}</div>
        ) : list.length === 0 ? (
          <div className="empty">{t('No employees yet. Add your first one, or export the blank sheet, fill it in and import it.')}</div>
        ) : (
          <div className="table-wrap">
            <table className="table stack-table">
              <thead>
                <tr>
                  <th>{t('Name')}</th>
                  <th>{t('Employment type')}</th>
                  <th>{t('Role / outlet')}</th>
                  <th className="num">{t('Pay')}</th>
                  <th>{t('Started')}</th>
                  <th>{t('Login')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id} className="clickable" onClick={() => navigate(`/hr/employees/${e.id}`)}>
                    <td className="lead">
                      <span className="dot" style={{ background: employeeColor(e) }} />
                      <Link className="btn-link" to={`/hr/employees/${e.id}`} onClick={(x) => x.stopPropagation()}><strong>{e.full_name}</strong></Link> {e.emp_code && <span className="muted small">{e.emp_code}</span>}
                      {e.active && missingDetails(e).length > 0 && <span className="badge warn" style={{ marginLeft: 6 }} title={t('Missing: {list}', { list: missingDetails(e).join(', ') })}>{t('Details missing')}</span>}
                      {!e.active && <span className="badge" style={{ marginLeft: 6 }}>{t('Former')}</span>}
                    </td>
                    <td data-label={t('Employment type')}>{e.employment_type === 'FT' ? t('Full-time') : t('Part-time')}</td>
                    <td data-label={t('Role / outlet')}>{[e.job_title, e.outlet].filter(Boolean).join(' · ') || <span className="muted">—</span>}</td>
                    <td className="num" data-label={t('Pay')}>{payLabel(e)}</td>
                    <td className="nowrap" data-label={t('Started')}>{formatDate(e.start_date)}</td>
                    <td data-label={t('Login')}>{e.user_id ? <span className="badge ok">{t('Active')}</span> : <span className="badge">{t('None')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {preview && (
        <EmployeeImport
          {...preview}
          onClose={() => setPreview(null)}
          onSaved={(added, updated) => {
            setPreview(null);
            setDone([
              updated ? t('{n} employee(s) updated.', { n: updated }) : '',
              added ? t('{n} employee(s) added. To let them sign in, open each person and create a login.', { n: added }) : '',
            ].filter(Boolean).join(' '));
            reload();
          }}
        />
      )}
    </>
  );
}
