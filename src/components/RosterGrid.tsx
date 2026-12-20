import { useEffect, useState } from 'react';
import { availabilityOn, describe } from '../lib/availability';
import { formatDayShort, shiftHours, todayYMD } from '../lib/dates';
import { employeeColor, hhmm } from '../lib/data';
import { t, tText } from '../lib/i18n';
import type { Availability, Away, Holiday, Shift, Staff } from '../lib/types';
import Icon from './Icon';

interface Props {
  days: string[];
  employees: Staff[];
  shifts: Shift[];
  leave: Away[];
  availability: Availability[];
  holidays: Holiday[];
  onAdd: (employeeId: string, date: string) => void;
  onOpen: (s: Shift) => void;
}

export function useNarrow() {
  const query = '(max-width: 700px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

/** A week at a glance: one row per person, one column per day. On a phone, one block per day. */
export default function RosterGrid({ days, employees, shifts, leave, availability, holidays, onAdd, onOpen }: Props) {
  const narrow = useNarrow();
  const today = todayYMD();
  const holiday = (d: string) => holidays.find((h) => h.date === d);
  const shiftsOf = (id: string, d: string) => shifts.filter((s) => s.employee_id === id && s.date === d).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const awayOn = (id: string, d: string) => leave.find((l) => l.employee_id === id && l.start_date <= d && l.end_date >= d);
  const working = (d: string) => new Set(shifts.filter((s) => s.date === d && s.status !== 'absent').map((s) => s.employee_id)).size;
  const hours = (s: Shift) => (s.status === 'absent' ? 0 : shiftHours(s.start_time, s.end_time, s.break_minutes));
  const times = (s: Shift) => `${hhmm(s.actual_start ?? s.start_time)}–${hhmm(s.actual_end ?? s.end_time)}`;

  const chip = (e: Staff, s: Shift, withName = false) => (
    <button key={s.id} type="button" className={`shift-chip${s.status === 'absent' ? ' absent' : ''}`} style={{ borderLeftColor: employeeColor(e) }}
      aria-label={t('Edit shift: {who}', { who: `${e.full_name}, ${formatDayShort(s.date)}, ${times(s)}` })} onClick={() => onOpen(s)}>
      {withName && <strong>{e.full_name}</strong>}
      <span>{times(s)}</span>
      {s.status === 'absent' && <small>{t('Absent')}</small>}
    </button>
  );
  const awayText = (a: Away) => a.leave_type ?? t('on leave');

  if (narrow) {
    const block = (d: string) => {
          const on = employees.flatMap((e) => shiftsOf(e.id, d).map((s) => ({ e, s }))).sort((a, b) => a.s.start_time.localeCompare(b.s.start_time));
          const off = employees.filter((e) => awayOn(e.id, d));
          return (
            <section key={d} className={`roster-day${d === today ? ' today' : ''}`}>
              <h3>{d === today && `${t('Today')} · `}{formatDayShort(d)} <span className="muted small">{t('{n} working', { n: working(d) })}</span></h3>
              {holiday(d) && <span className="badge warn">{tText(holiday(d)!.name)}</span>}
              {on.map(({ e, s }) => chip(e, s, true))}
              {off.length > 0 && <p className="muted small">{t('On leave')}: {off.map((e) => e.full_name).join(', ')}</p>}
              <button type="button" className="btn btn-sm" onClick={() => onAdd('', d)}><Icon name="plus" size={14} /> {t('Add shift')}</button>
            </section>
          );
    };
    // Past days are folded away, so a phone opens on today.
    const past = days.includes(today) ? days.filter((d) => d < today) : [];
    return (
      <div>
        {past.length > 0 && <details className="earlier"><summary>{t('Earlier this week')}</summary>{past.map(block)}</details>}
        {days.filter((d) => !past.includes(d)).map(block)}
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="roster-grid">
        <thead>
          <tr>
            <th>{t('Employee')}</th>
            {days.map((d) => (
              <th key={d} className={d === today ? 'today' : ''}>
                {formatDayShort(d)}
                {d === today && <small>{t('Today')}</small>}
                {holiday(d) && <small className="holiday">{tText(holiday(d)!.name)}</small>}
              </th>
            ))}
            <th className="num">{t('Hours')}</th>
          </tr>
        </thead>
        <tbody>
          {employees.map((e) => (
            <tr key={e.id}>
              <th scope="row"><span className="dot" style={{ background: employeeColor(e) }} />{e.full_name}</th>
              {days.map((d) => {
                const mine = shiftsOf(e.id, d);
                const away = awayOn(e.id, d);
                const av = availabilityOn(e.id, d, availability);
                return (
                  <td key={d} className={d === today ? 'today' : ''}>
                    {mine.map((s) => chip(e, s))}
                    {away && <span className="cell-note away">{awayText(away)}</span>}
                    {!away && !mine.length && av.status === 'unavailable' && <span className="cell-note" title={describe(av)}>{t("Can't work")}</span>}
                    <button type="button" className="cell-add" title={away ? undefined : describe(av)} aria-label={t('Add shift for {who}', { who: `${e.full_name}, ${formatDayShort(d)}` })} onClick={() => onAdd(e.id, d)}><Icon name="plus" size={14} /></button>
                  </td>
                );
              })}
              <td className="num"><strong>{Number(days.reduce((a, d) => a + shiftsOf(e.id, d).reduce((x, s) => x + hours(s), 0), 0).toFixed(2)) || '—'}</strong></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('People working')}</th>
            {days.map((d) => <td key={d} className={d === today ? 'today' : ''}>{working(d) || '—'}</td>)}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
