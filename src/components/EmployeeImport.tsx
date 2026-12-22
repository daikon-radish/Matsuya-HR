import { useState } from 'react';
import { errorMessage } from '../lib/data';
import { formatDate } from '../lib/dates';
import type { ImportResult } from '../lib/employeeSheet';
import { t } from '../lib/i18n';
import { must, supabase } from '../lib/supabase';
import type { Employee } from '../lib/types';
import { payLabel } from '../pages/hr/Employees';
import Modal from './Modal';

interface Props {
  file: string;
  result: ImportResult;
  onClose: () => void;
  onSaved: (added: number, updated: number) => void;
}

/** Shows who an employee sheet would add and what it would change, and saves it once HR agrees. Nothing is saved before that. */
export default function EmployeeImport({ file, result, onClose, onSaved }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const good = result.rows.filter((r) => !r.errors.length);
  const bad = result.rows.filter((r) => r.errors.length);
  const changes = result.updates.filter((u) => !u.errors.length);
  const stuck = result.updates.filter((u) => u.errors.length);
  const nothing = !result.rows.length && !result.updates.length;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      // One request, so either everything is saved or nothing is.
      const record = ({ created_at: _c, ...e }: Employee & { created_at?: string }): Employee => e;
      const rows: Employee[] = [
        ...changes.map((u) => record(u.after)),
        ...good.map((r) => ({ id: crypto.randomUUID(), user_id: null, ...r.draft })),
      ];
      must(await supabase.from('employees').upsert(rows, { onConflict: 'id' }));
      onSaved(good.length, changes.length);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const label =
    good.length && changes.length
      ? t('Add {n}, update {m}', { n: good.length, m: changes.length })
      : good.length
        ? t('Add {n} employee(s)', { n: good.length })
        : t('Update {n} employee(s)', { n: changes.length });

  return (
    <Modal
      title={t('Import employees')}
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{good.length || changes.length ? t('Cancel') : t('Close')}</button>
          {(good.length > 0 || changes.length > 0) && <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? t('Saving…') : label}</button>}
        </>
      }
    >
      {error && <div className="alert error" role="alert">{error}</div>}
      <p className="muted small" style={{ marginTop: 0 }}>{file}</p>
      {nothing && <div className="alert info" role="status">{t('Nothing in this file is new or different from the app. To change someone, edit their row; to add someone, use an empty row at the bottom. Then save and import it again.')}</div>}
      {bad.length + stuck.length > 0 && <div className="alert error" role="alert">{t("{n} row(s) can't be saved yet. Fix them in Excel and import the file again. The rest can be saved now.", { n: bad.length + stuck.length })}</div>}
      {[...good, ...changes].some((r) => r.missing.length) && <div className="alert warn" role="status">{t('Some details needed for correct CPF are missing. You can still save and fill them in later, before running payroll.')}</div>}

      {result.updates.length > 0 && (
        <section className="mb">
          <h3>{t('Changes to people already in the app')}</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>{t('Row')}</th><th>{t('Name')}</th><th>{t('What changes')}</th><th>{t('Result')}</th></tr>
              </thead>
              <tbody>
                {[...stuck, ...changes].map((u) => (
                  <tr key={u.line}>
                    <td>{u.line}</td>
                    <td><strong>{u.name}</strong></td>
                    <td>
                      {u.changes.map((c) => (
                        <div key={c.column} className="small">
                          <span className="muted">{c.column}:</span> <s className="muted">{c.from}</s> → <strong>{c.to}</strong>
                        </div>
                      ))}
                    </td>
                    <td>
                      {u.errors.length ? <span className="badge danger">{t("Can't be updated")}</span> : <span className="badge ok">{t('Will be updated')}</span>}
                      {u.errors.map((x) => <div key={x} className="small" style={{ color: 'var(--danger)' }}>{x}</div>)}
                      {!u.errors.length && u.missing.length > 0 && <div className="small" style={{ color: 'var(--warn)' }}>{t('Missing: {list}', { list: u.missing.join(', ') })}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">{t('Empty cells leave what is in the app as it is. To clear a detail or rename someone, do it in the app.')}</p>
        </section>
      )}

      {result.rows.length > 0 && (
        <section>
          {result.updates.length > 0 && <h3>{t('New people')}</h3>}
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
        </section>
      )}
      {result.already.length > 0 && <p className="muted small mt">{t('{n} already in the app with nothing changed.', { n: result.already.length })}</p>}
      {result.unused.length > 0 && <div className="alert warn" role="status">{t("These columns aren't used, because the app doesn't know them: {names}", { names: result.unused.join(', ') })}</div>}
    </Modal>
  );
}
