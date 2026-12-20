import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/Modal';
import MonthPicker, { currentMonth } from '../../components/MonthPicker';
import ShiftModal, { draftFromShift, type ShiftDraft } from '../../components/ShiftModal';
import { useAuth } from '../../lib/auth';
import { needsWork, summarise } from '../../lib/clock';
import { loadDraft } from '../../lib/clockDraft';
import { formatDate, formatDay, monthRange, shiftHours, todayYMD, WEEKDAY_SHORT, weekday } from '../../lib/dates';
import { employeeColor, errorMessage, hhmm, loadHolidays, loadStaff, useLoad } from '../../lib/data';
import { downloadWorkbook, parseDateCell, parseTimeCell, readFirstSheet } from '../../lib/excel';
import { inEnglish, t } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import type { Shift, Staff } from '../../lib/types';

function paidHours(s: Shift): number {
  if (s.status === 'absent') return 0;
  if (s.actual_start && s.actual_end) return shiftHours(s.actual_start, s.actual_end, s.actual_break_minutes ?? s.break_minutes);
  return shiftHours(s.start_time, s.end_time, s.break_minutes);
}

interface ImportRow {
  line: number;
  employee?: Staff;
  name: string;
  date: string | null;
  start: string | null;
  end: string | null;
  breakMin: number;
  error?: string;
  existing?: Shift;
}

export default function Timesheets() {
  const [{ year, month }, setYM] = useState(currentMonth());
  const [start, end] = monthRange(year, month);
  const { isHR, session } = useAuth();
  const employees = useLoad(() => loadStaff(isHR), [isHR]);
  const holidays = useLoad(loadHolidays, []);
  const shifts = useLoad(async () => must(await supabase.from('shifts').select('*').gte('date', start).lte('date', end).order('date').order('start_time')) as Shift[], [start, end]);
  const [filter, setFilter] = useState('');
  const [modal, setModal] = useState<ShiftDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importRows, setImportRows] = useState<ImportRow[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Days left unfinished on the Daily clock-ins page
  const waiting = useMemo(() => (loadDraft(session!.user.id)?.days ?? []).filter((d) => needsWork(summarise(d))).length, [session]);

  const empList = employees.data ?? [];
  const byId = useMemo(() => new Map(empList.map((e) => [e.id, e])), [empList]);
  const phDates = useMemo(() => new Set((holidays.data ?? []).map((h) => h.date)), [holidays.data]);
  const list = (shifts.data ?? []).filter((s) => !filter || s.employee_id === filter);

  const totals = useMemo(() => {
    const m = new Map<string, { hours: number; shifts: number; ph: number; absent: number; unconfirmed: number }>();
    for (const s of shifts.data ?? []) {
      const x = m.get(s.employee_id) ?? { hours: 0, shifts: 0, ph: 0, absent: 0, unconfirmed: 0 };
      const h = paidHours(s);
      x.hours += h;
      if (s.status === 'absent') x.absent++;
      else x.shifts++;
      if (s.status === 'scheduled') x.unconfirmed++;
      if (phDates.has(s.date) && s.status !== 'absent') x.ph += h;
      m.set(s.employee_id, x);
    }
    return m;
  }, [shifts.data, phDates]);

  async function confirmOne(s: Shift) {
    try {
      must(await supabase.from('shifts').update({ status: 'worked' }).eq('id', s.id));
      shifts.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function confirmPast() {
    const today = todayYMD();
    const ids = (shifts.data ?? []).filter((s) => s.status === 'scheduled' && s.date < today).map((s) => s.id);
    if (!ids.length) return setError(t('No past scheduled shifts to confirm this month.'));
    if (!confirm(t('Mark {n} past shift(s) as worked, using the scheduled hours?', { n: ids.length }))) return;
    try {
      must(await supabase.from('shifts').update({ status: 'worked' }).in('id', ids));
      shifts.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function onFile(file: File) {
    setError(null);
    try {
      const raw = await readFirstSheet(file);
      const find = (name: string) => {
        const n = name.trim().toLowerCase();
        return empList.find((e) => e.emp_code?.toLowerCase() === n) ?? empList.find((e) => e.full_name.trim().toLowerCase() === n);
      };
      const pick = (r: Record<string, unknown>, ...keys: string[]) => {
        const k = Object.keys(r).find((key) => keys.some((want) => key.trim().toLowerCase().startsWith(want)));
        return k ? r[k] : null;
      };
      const rows: ImportRow[] = raw.map((r, i) => {
        const name = String(pick(r, 'employee', 'name', 'staff', '従業員', '氏名') ?? '').trim();
        const row: ImportRow = {
          line: i + 2,
          name,
          employee: name ? find(name) : undefined,
          date: parseDateCell(pick(r, 'date', '日付')),
          start: parseTimeCell(pick(r, 'start', 'in', 'time in', '開始', '出勤')),
          end: parseTimeCell(pick(r, 'end', 'out', 'time out', '終了', '退勤')),
          breakMin: Number(pick(r, 'break', '休憩') ?? 0) || 0,
        };
        if (!name) row.error = t('No employee');
        else if (!row.employee) row.error = t('No employee called "{name}"', { name });
        else if (!row.date) row.error = t('Date not recognised');
        else if (!row.start || !row.end) row.error = t('Start/end time not recognised');
        return row;
      });
      // Match against existing shifts on the file's dates, whichever month they're in.
      const dates = rows.map((r) => r.date).filter((d): d is string => Boolean(d)).sort();
      if (dates.length) {
        const existing = must(await supabase.from('shifts').select('*').gte('date', dates[0]).lte('date', dates[dates.length - 1])) as Shift[];
        for (const r of rows) {
          if (r.employee && r.date) r.existing = existing.find((s) => s.employee_id === r.employee!.id && s.date === r.date);
        }
      }
      setImportRows(rows.filter((r) => r.name || r.date));
    } catch (err) {
      setError(t("Couldn't read that file: {error}", { error: errorMessage(err) }));
    }
  }

  async function commitImport() {
    if (!importRows) return;
    const good = importRows.filter((r) => !r.error);
    try {
      for (const r of good) {
        if (r.existing) {
          must(
            await supabase
              .from('shifts')
              .update({ actual_start: r.start, actual_end: r.end, actual_break_minutes: r.breakMin, status: 'worked' })
              .eq('id', r.existing.id),
          );
        }
      }
      const inserts = good
        .filter((r) => !r.existing)
        .map((r) => ({ employee_id: r.employee!.id, date: r.date, start_time: r.start, end_time: r.end, break_minutes: r.breakMin, status: 'worked' }));
      if (inserts.length) must(await supabase.from('shifts').insert(inserts));
      setImportRows(null);
      shifts.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function exportExcel() {
    const detail = (shifts.data ?? []).map((s) => [
      byId.get(s.employee_id)?.full_name ?? '',
      s.date,
      WEEKDAY_SHORT[weekday(s.date)],
      hhmm(s.start_time),
      hhmm(s.end_time),
      hhmm(s.actual_start),
      hhmm(s.actual_end),
      s.actual_break_minutes ?? s.break_minutes,
      Number(paidHours(s).toFixed(2)),
      s.status,
      phDates.has(s.date) ? 'PH' : '',
      s.note ?? '',
    ]);
    const summary = empList
      .filter((e) => totals.has(e.id))
      .map((e) => {
        const x = totals.get(e.id)!;
        return [e.full_name, e.employment_type, x.shifts, Number(x.hours.toFixed(2)), Number(x.ph.toFixed(2)), x.absent, x.unconfirmed];
      });
    downloadWorkbook(`Timesheet ${year}-${String(month).padStart(2, '0')}.xlsx`, [
      { name: 'Summary', rows: [['Employee', 'Type', 'Shifts', 'Paid hours', 'PH hours', 'Absent', 'Unconfirmed'], ...summary], widths: [24, 6, 8, 10, 9, 8, 11] },
      {
        name: 'Shifts',
        rows: [['Employee', 'Date', 'Day', 'Sched start', 'Sched end', 'Actual start', 'Actual end', 'Break (min)', 'Paid hours', 'Status', 'PH', 'Note'], ...detail],
        widths: [24, 11, 5, 10, 10, 11, 10, 10, 10, 10, 4, 24],
      },
    ]);
  }

  const newShift = (): ShiftDraft => ({
    employee_id: filter,
    date: todayYMD() >= start && todayYMD() <= end ? todayYMD() : start,
    start_time: '10:00',
    end_time: '18:00',
    break_minutes: 60,
    actual_start: '',
    actual_end: '',
    actual_break_minutes: '',
    status: 'worked',
    day_type: 'auto',
    note: '',
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Timesheets')}</h1>
          <p>{t('Hours actually worked. These feed straight into payroll.')}</p>
        </div>
        <div className="row">
          <button className="btn" title={t('A sheet with the columns Employee, Date, Start, End and Break (min)')} onClick={() => fileRef.current?.click()}>{t('Import from Excel')}</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
          <button className="btn" onClick={() => inEnglish(exportExcel)}>{t('Export to Excel')}</button>
          <button className="btn" onClick={() => setModal(newShift())}>{t('Add hours')}</button>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}

      <Link to="/hr/timesheets/clock-ins" className="clock-banner mb">
        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />
        </svg>
        <span className="text">
          <strong>{t('Daily clock-ins')}</strong>
          <span>{waiting ? t('{n} day(s) still need a missing time.', { n: waiting }) : t("Upload the time clock's file and the hours are worked out for you.")}</span>
        </span>
        <span className="btn btn-primary">{waiting ? t('Continue') : t('Upload clock-ins')}</span>
      </Link>

      <div className="card">
        <div className="card-head">
          <MonthPicker year={year} month={month} onChange={(y, m) => setYM({ year: y, month: m })} />
          <div className="row">
            <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 220 }}>
              <option value="">{t('All employees')}</option>
              {empList.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </select>
            <button className="btn" onClick={confirmPast}>{t('Confirm past shifts')}</button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('Employee')}</th>
                <th className="num">{t('Shifts')}</th>
                <th className="num">{t('Paid hours')}</th>
                <th className="num">{t('PH hours')}</th>
                <th className="num">{t('Absent')}</th>
                <th>{t('Status')}</th>
              </tr>
            </thead>
            <tbody>
              {empList.filter((e) => totals.has(e.id) && (!filter || e.id === filter)).map((e) => {
                const x = totals.get(e.id)!;
                return (
                  <tr key={e.id}>
                    <td><span className="dot" style={{ background: employeeColor(e) }} />{e.full_name}</td>
                    <td className="num">{x.shifts}</td>
                    <td className="num">{x.hours.toFixed(2)}</td>
                    <td className="num">{x.ph ? x.ph.toFixed(2) : '—'}</td>
                    <td className="num">{x.absent || '—'}</td>
                    <td>{x.unconfirmed ? <span className="badge warn">{t('{n} unconfirmed', { n: x.unconfirmed })}</span> : <span className="badge ok">{t('Confirmed')}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!totals.size && !shifts.loading && <div className="empty">{t('No hours recorded for this month yet.')}</div>}
        </div>
      </div>

      <div className="card">
        <h2 className="mb">{t('Shifts')}</h2>
        {shifts.loading ? (
          <div className="loading">{t('Loading…')}</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('Date')}</th>
                  <th>{t('Employee')}</th>
                  <th>{t('Scheduled')}</th>
                  <th>{t('Actual')}</th>
                  <th className="num">{t('Break')}</th>
                  <th className="num">{t('Hours')}</th>
                  <th>{t('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} className="clickable" onClick={() => setModal(draftFromShift(s))}>
                    <td className="nowrap">
                      {formatDay(s.date)} {phDates.has(s.date) && <span className="badge warn">{t('PH')}</span>}
                    </td>
                    <td>{byId.get(s.employee_id)?.full_name}</td>
                    <td className="nowrap">{hhmm(s.start_time)}–{hhmm(s.end_time)}</td>
                    <td className="nowrap">{s.actual_start ? `${hhmm(s.actual_start)}–${hhmm(s.actual_end)}` : <span className="muted">{t('as scheduled')}</span>}</td>
                    <td className="num">{t('{n}m', { n: s.actual_break_minutes ?? s.break_minutes })}</td>
                    <td className="num">{paidHours(s).toFixed(2)}</td>
                    <td className="nowrap">
                      <span className={`badge ${s.status === 'worked' ? 'ok' : s.status === 'absent' ? 'danger' : ''}`}>{t(s.status)}</span>
                      {s.status === 'scheduled' && (
                        <button className="btn btn-sm" style={{ marginLeft: 8 }} title={t('Mark as worked, using the scheduled hours')}
                          onClick={(e) => { e.stopPropagation(); confirmOne(s); }}>
                          {t('Confirm')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.length && <div className="empty">{t('No shifts.')}</div>}
          </div>
        )}
      </div>

      {modal && (
        <ShiftModal
          initial={modal}
          employees={empList}
          canDelete={isHR || modal.status === 'scheduled'}
          availability={[]}
          leave={[]}
          shifts={shifts.data ?? []}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            shifts.reload();
          }}
        />
      )}

      {importRows && (
        <Modal
          title={t('Import hours')}
          wide
          onClose={() => setImportRows(null)}
          footer={
            <>
              <button className="btn" onClick={() => setImportRows(null)}>{t('Cancel')}</button>
              <button className="btn btn-primary" onClick={commitImport} disabled={!importRows.some((r) => !r.error)}>
                {t('Import {n} row(s)', { n: importRows.filter((r) => !r.error).length })}
              </button>
            </>
          }
        >
          <p className="muted small">
            {t('Rows matching an existing shift (same person and date) update its actual hours. Other rows become new shifts. All imported rows are marked as worked. Rows with problems are skipped.')}
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>{t('Row')}</th><th>{t('Employee')}</th><th>{t('Date')}</th><th>{t('Hours')}</th><th>{t('Result')}</th></tr>
              </thead>
              <tbody>
                {importRows.map((r) => (
                  <tr key={r.line}>
                    <td>{r.line}</td>
                    <td>{r.employee?.full_name ?? r.name}</td>
                    <td className="nowrap">{r.date ? formatDate(r.date) : '—'}</td>
                    <td className="nowrap">{r.start && r.end ? `${r.start}–${r.end} (${t('{n}m break', { n: r.breakMin })})` : '—'}</td>
                    <td>
                      {r.error ? <span className="badge danger">{r.error}</span> : r.existing ? <span className="badge info">{t('Update shift')}</span> : <span className="badge ok">{t('New shift')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </>
  );
}
