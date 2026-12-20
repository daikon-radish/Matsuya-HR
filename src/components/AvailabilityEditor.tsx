import { useEffect, useState } from 'react';
import { formatDate, formatDay, todayYMD, weekdayName } from '../lib/dates';
import { errorMessage, hhmm, useLoad } from '../lib/data';
import { t } from '../lib/i18n';
import { must, supabase } from '../lib/supabase';
import type { Availability } from '../lib/types';
import { toast, useUnsaved } from './dialogs';
import Icon from './Icon';
import LoadError from './LoadError';

interface WeekRow {
  on: boolean;
  start: string;
  end: string;
  note: string;
}

const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function AvailabilityEditor({ employeeId }: { employeeId: string }) {
  const { data, error, reload } = useLoad(
    async () => must(await supabase.from('availability').select('*').eq('employee_id', employeeId).order('date')) as Availability[],
    [employeeId],
  );
  const [week, setWeek] = useState<Record<number, WeekRow>>({});
  const [saved, setSaved] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useUnsaved(saved !== '' && JSON.stringify(week) !== saved);
  const [busy, setBusy] = useState(false);
  const [one, setOne] = useState({ date: todayYMD(), available: false, allDay: true, start: '09:00', end: '18:00', note: '' });

  useEffect(() => {
    const rows: Record<number, WeekRow> = {};
    for (const d of ORDER) {
      const r = data?.find((a) => a.weekday === d);
      rows[d] = r
        ? { on: r.available, start: hhmm(r.start_time) || '09:00', end: hhmm(r.end_time) || '22:00', note: r.note ?? '' }
        : { on: false, start: '09:00', end: '22:00', note: '' };
    }
    setWeek(rows);
    if (data) setSaved(JSON.stringify(rows));
  }, [data]);

  const ticked = ORDER.filter((d) => week[d]?.on);
  const uneven = ticked.length > 1 && ticked.some((d) => week[d].start !== week[ticked[0]].start || week[d].end !== week[ticked[0]].end);
  const exceptions = (data ?? []).filter((a) => a.date && a.date >= todayYMD());

  async function saveWeek() {
    setBusy(true);
    setProblem(null);
    try {
      const rows = ORDER.filter((d) => week[d]?.on).map((d) => ({
        employee_id: employeeId,
        weekday: d,
        start_time: week[d].start,
        end_time: week[d].end,
        available: true,
        note: week[d].note || null,
      }));
      // Add the new week before removing the old one, so a lost connection can't leave them with nothing.
      const old = (data ?? []).filter((a) => a.weekday != null).map((a) => a.id);
      if (rows.length) must(await supabase.from('availability').insert(rows));
      if (old.length) must(await supabase.from('availability').delete().in('id', old));
      toast(t('Weekly availability saved'));
      reload();
    } catch (err) {
      setProblem(errorMessage(err));
    }
    setBusy(false);
  }

  async function addException() {
    setProblem(null);
    try {
      must(
        await supabase.from('availability').insert({
          employee_id: employeeId,
          date: one.date,
          available: one.available,
          start_time: one.allDay ? null : one.start,
          end_time: one.allDay ? null : one.end,
          note: one.note || null,
        }),
      );
      setOne((o) => ({ ...o, note: '' }));
      toast(t('{date} added', { date: formatDate(one.date) }));
      reload();
    } catch (err) {
      setProblem(errorMessage(err));
    }
  }

  async function removeException(a: Availability) {
    try {
      must(await supabase.from('availability').delete().eq('id', a.id));
      reload();
      toast(t('{date} removed', { date: formatDate(a.date) }), async () => {
        must(await supabase.from('availability').insert(a));
        reload();
      });
    } catch (err) {
      setProblem(errorMessage(err));
    }
  }

  const setDay = (d: number, patch: Partial<WeekRow>) => setWeek((w) => ({ ...w, [d]: { ...w[d], ...patch } }));

  return (
    <div className="stack">
      <LoadError from={[{ error, reload }]} />
      {problem && <div className="alert error" role="alert">{problem}</div>}
      <div>
        <h2>{t('Usual weekly availability')}</h2>
        <p className="muted">{t("Tick the days you can work and the hours you're free. HR uses this when assigning shifts.")}</p>
      </div>
      <div className="avail-grid">
        {ORDER.map((d) =>
          week[d] ? (
            <div key={d} className={`avail-row${week[d].on ? '' : ' off'}`}>
              <label className="check">
                <input type="checkbox" checked={week[d].on} onChange={(e) => setDay(d, { on: e.target.checked })} />
                {weekdayName(d)}
              </label>
              <div className="avail-day">
                {week[d].on ? (
                  <>
                    <input type="time" value={week[d].start} onChange={(e) => setDay(d, { start: e.target.value })} aria-label={t('{day} from', { day: weekdayName(d) })} />
                    <span className="muted">–</span>
                    <input type="time" value={week[d].end} onChange={(e) => setDay(d, { end: e.target.value })} aria-label={t('{day} until', { day: weekdayName(d) })} />
                    <input className="avail-note" aria-label={t('Note (optional)')} placeholder={t('Note (optional)')} value={week[d].note} onChange={(e) => setDay(d, { note: e.target.value })} />
                  </>
                ) : (
                  <span className="muted small">{t('Not available')}</span>
                )}
              </div>
            </div>
          ) : null,
        )}
      </div>
      <div className="row">
        <button className="btn btn-primary" onClick={saveWeek} disabled={busy || !data}>{busy ? t('Saving…') : t('Save weekly availability')}</button>
        {uneven && <button type="button" className="btn" onClick={() => setWeek((w) => Object.fromEntries(ORDER.map((d) => [d, w[d].on ? { ...w[d], start: w[ticked[0]].start, end: w[ticked[0]].end } : w[d]])))}>{t("Use {day}'s hours for every ticked day", { day: weekdayName(ticked[0]) })}</button>}
      </div>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
        <h2>{t('Specific dates')}</h2>
        <p className="muted">{t('For one-off changes, e.g. exams, a trip, or an extra day you can work.')}</p>
      </div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label className="field" style={{ width: 160 }}>
          {t('Date')}
          <input type="date" min={todayYMD()} value={one.date} onChange={(e) => setOne({ ...one, date: e.target.value })} />
        </label>
        <label className="field" style={{ width: 160 }}>
          {t('I am')}
          <select value={one.available ? 'yes' : 'no'} onChange={(e) => setOne({ ...one, available: e.target.value === 'yes' })}>
            <option value="no">{t('Not available')}</option>
            <option value="yes">{t('Available')}</option>
          </select>
        </label>
        <label className="check" style={{ paddingBottom: 8 }}>
          <input type="checkbox" checked={one.allDay} onChange={(e) => setOne({ ...one, allDay: e.target.checked })} /> {t('All day')}
        </label>
        {!one.allDay && (
          <>
            <label className="field" style={{ width: 120 }}>
              {t('From')}
              <input type="time" value={one.start} onChange={(e) => setOne({ ...one, start: e.target.value })} />
            </label>
            <label className="field" style={{ width: 120 }}>
              {t('To')}
              <input type="time" value={one.end} onChange={(e) => setOne({ ...one, end: e.target.value })} />
            </label>
          </>
        )}
        <label className="field" style={{ flex: 1, minWidth: 160 }}>
          {t('Note')}
          <input value={one.note} onChange={(e) => setOne({ ...one, note: e.target.value })} />
        </label>
        <button className="btn" onClick={addException}>{t('Add')}</button>
      </div>
      {exceptions.length > 0 && (
        <ul className="people">
          {exceptions.map((a) => (
            <li key={a.id}>
              <span>
                <strong>{formatDay(a.date!)}</strong>{' '}
                {a.available ? <span className="badge ok">{t('Available')}</span> : <span className="badge danger">{t('Not available')}</span>}
                <span className="block muted small">{a.start_time ? `${hhmm(a.start_time)}–${hhmm(a.end_time)}` : t('All day')}{a.note && ` · ${a.note}`}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-icon" aria-label={t('Remove {name}', { name: formatDay(a.date!) })} onClick={() => removeException(a)}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
