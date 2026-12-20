import { useState } from 'react';
import { errorMessage } from '../lib/data';
import { formatDate } from '../lib/dates';
import type { ImportResult } from '../lib/employeeSheet';
import { t } from '../lib/i18n';
import { must, supabase } from '../lib/supabase';
import { payLabel } from '../pages/hr/Employees';
import Modal from './Modal';

interface Props {
  file: string;
  result: ImportResult;
  onClose: () => void;
  onAdded: (count: number) => void;
}

/** Shows who an employee sheet would add, and adds them once HR agrees. Nothing is saved before that. */
export default function EmployeeImport({ file, result, onClose, onAdded }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const good = result.rows.filter((r) => !r.errors.length);
  const bad = result.rows.filter((r) => r.errors.length);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      // One request, so either everyone is added or no one is.
      must(await supabase.from('employees').insert(good.map((r) => r.draft)));
      onAdded(good.length);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('Import employees')}
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{good.length ? t('Cancel') : t('Close')}</button>
          {good.length > 0 && <button className="btn btn-primary" onClick={add} disabled={busy}>{busy ? t('Adding…') : t('Add {n} employee(s)', { n: good.length })}</button>}
        </>
      }
    >
      {error && <div className="alert error" role="alert">{error}</div>}
      <p className="muted small" style={{ marginTop: 0 }}>{file}</p>
      {!result.rows.length && <div className="alert info" role="status">{t('There is nobody new in this file. Add new people in the empty rows at the bottom, save it, then import it again.')}</div>}
      {bad.length > 0 && <div className="alert error" role="alert">{t("{n} row(s) can't be added yet. Fix them in Excel and import the file again: anyone already added is skipped.", { n: bad.length })}</div>}
      {good.some((r) => r.missing.length) && <div className="alert warn" role="status">{t('Some details needed for correct CPF are missing. You can still add these people and fill the details in later, before running payroll.')}</div>}
      {result.rows.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{t('Row')}</th><th>{t('Name')}</th><th>{t('Employment type')}</th><th className="num">{t('Pay')}</th><th>{t('Started')}</th><th>{t('Result')}</th></tr>
            </thead>
            <tbody>
              {[...bad, ...good].map((r) => (
                <tr key={r.line}>
                  <td>{r.line}</td>
                  <td><strong>{r.name || '—'}</strong> {r.draft.emp_code && <span className="muted small">{r.draft.emp_code}</span>}</td>
                  <td className="nowrap">{r.type ? t(r.type === 'FT' ? 'Full-time' : 'Part-time') : '—'}</td>
                  <td className="num">{(r.draft.monthly_basic ?? r.draft.hourly_rate) == null ? '—' : payLabel(r.draft)}</td>
                  <td className="nowrap">{r.draft.start_date ? formatDate(r.draft.start_date) : '—'}</td>
                  <td>
                    {r.errors.length ? <span className="badge danger">{t("Can't be added")}</span> : <span className="badge ok">{t('Will be added')}</span>}
                    {r.errors.map((x) => <div key={x} className="small" style={{ color: 'var(--danger)' }}>{x}</div>)}
                    {!r.errors.length && r.missing.length > 0 && <div className="small" style={{ color: 'var(--warn)' }}>{t('Missing: {list}', { list: r.missing.join(', ') })}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.already.length > 0 && <p className="muted small mt">{t('{n} already in the app, left as they are.', { n: result.already.length })}</p>}
      {result.changed.length > 0 && <div className="alert info" role="status">{t("These people's rows are different from the app. Importing only adds new people, so change them in the app instead: {names}", { names: result.changed.join(', ') })}</div>}
      {result.unused.length > 0 && <div className="alert warn" role="status">{t("These columns aren't used, because the app doesn't know them: {names}", { names: result.unused.join(', ') })}</div>}
    </Modal>
  );
}
