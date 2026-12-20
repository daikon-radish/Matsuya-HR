import { useRef, useState } from 'react';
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
  const list = (data ?? []).filter((e) => showInactive || e.active);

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
          <button className="btn" onClick={exportExcel} disabled={!data} title={t('Everyone in one sheet, with dropdowns. Add new people at the bottom, then import it.')}>{t('Export to Excel')}</button>
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={!data} title={t('Adds the new people in the sheet. You see who before anything is saved.')}>{t('Import from Excel')}</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
          <Link className="btn btn-primary" to="/hr/employees/new">{t('Add employee')}</Link>
        </div>
      </div>
      {problem && <div className="alert error">{problem}</div>}
      {done && <div className="alert ok">{done}</div>}
      <div className="card">
        <div className="card-head">
          <h2>{t(showInactive ? '{n} employees' : '{n} active employees', { n: list.length })}</h2>
          <label className="check">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> {t('Show former staff')}
          </label>
        </div>
        {error && <div className="alert error">{error}</div>}
        {loading ? (
          <div className="loading">{t('Loading…')}</div>
        ) : list.length === 0 ? (
          <div className="empty">{t('No employees yet. Add your first one, or export the blank sheet, fill it in and import it.')}</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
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
                    <td>
                      <span className="dot" style={{ background: employeeColor(e) }} />
                      <strong>{e.full_name}</strong> {e.emp_code && <span className="muted small">{e.emp_code}</span>}
                      {e.active && missingDetails(e).length > 0 && <span className="badge warn" style={{ marginLeft: 6 }} title={t('Missing: {list}', { list: missingDetails(e).join(', ') })}>{t('Details missing')}</span>}
                      {!e.active && <span className="badge" style={{ marginLeft: 6 }}>{t('Former')}</span>}
                    </td>
                    <td>{e.employment_type === 'FT' ? t('Full-time') : t('Part-time')}</td>
                    <td>{[e.job_title, e.outlet].filter(Boolean).join(' · ') || <span className="muted">—</span>}</td>
                    <td className="num">{payLabel(e)}</td>
                    <td className="nowrap">{formatDate(e.start_date)}</td>
                    <td>{e.user_id ? <span className="badge ok">{t('Active')}</span> : <span className="badge">{t('None')}</span>}</td>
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
          onAdded={(n) => {
            setPreview(null);
            setDone(t('{n} employee(s) added. To let them sign in, open each person and create a login.', { n }));
            reload();
          }}
        />
      )}
    </>
  );
}
