import type { DatesSetArg, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import FullCalendar from '@fullcalendar/react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadError from '../../components/LoadError';
import MonthPicker, { currentMonth } from '../../components/MonthPicker';
import { useNarrow } from '../../components/RosterGrid';
import { useAuth } from '../../lib/auth';
import { addDays, formatDay, localYMD, monthRange, shiftHours, todayYMD } from '../../lib/dates';
import { employeeColor, hhmm, loadHolidays, loadLeaveTypes, useLoad } from '../../lib/data';
import { t, tText } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import type { LeaveRequest, Shift } from '../../lib/types';
import { calendarLocale, holidayEvents, shiftEvent } from '../hr/Roster';

export default function MyShifts() {
  const { employee } = useAuth();
  const narrow = useNarrow();
  const today = todayYMD();
  const [{ year, month }, setYM] = useState(currentMonth());
  const [shown, setShown] = useState<{ start: string; end: string } | null>(null);
  // The calendar also shows days from the months either side.
  const [monthStart, monthEnd] = monthRange(year, month);
  const start = narrow ? monthStart : shown?.start ?? monthStart;
  const end = narrow ? monthEnd : shown ? addDays(shown.end, -1) : monthEnd;
  const holidays = useLoad(loadHolidays, []);
  const types = useLoad(loadLeaveTypes, []);
  const data = useLoad(async () => {
    const [s, l] = await Promise.all([
      supabase.from('shifts').select('*').eq('employee_id', employee!.id).gte('date', start).lte('date', end).order('date').order('start_time'),
      supabase.from('leave_requests').select('*').eq('employee_id', employee!.id).in('status', ['approved', 'pending']).lte('start_date', end).gte('end_date', start),
    ]);
    return { shifts: must(s) as Shift[], leave: must(l) as LeaveRequest[] };
  }, [employee?.id, start, end]);

  const typeName = (code: string) => tText(types.data?.find((x) => x.code === code)?.name ?? code);
  const events = useMemo(() => {
    if (!employee || !data.data) return [];
    const out: EventInput[] = data.data.shifts.map((s) => shiftEvent(s, s.status === 'absent' ? t('Absent') : '', employeeColor(employee)));
    for (const l of data.data.leave) {
      out.push({ title: `${typeName(l.leave_type)}${l.status === 'pending' ? ` ${t('(pending)')}` : ''}`, start: l.start_date, end: addDays(l.end_date, 1), allDay: true, backgroundColor: '#e5e7eb', borderColor: '#d1d5db', textColor: '#374151' });
    }
    return [...out, ...holidayEvents(holidays.data ?? [])];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data, holidays.data, types.data, employee]);

  if (!employee) return null;
  const item = (s: Shift) => (
    <li key={s.id} className={s.date === today ? 'today' : ''}>
      <span><strong>{s.date === today ? t('Today') : formatDay(s.date)}</strong>{s.status === 'absent' && <span className="badge danger" style={{ marginLeft: 8 }}>{t('Absent')}</span>}</span>
      <span><strong>{hhmm(s.actual_start ?? s.start_time)}–{hhmm(s.actual_end ?? s.end_time)}</strong><br /><span className="muted small">{t('{n} hours', { n: Number(shiftHours(s.actual_start ?? s.start_time, s.actual_end ?? s.end_time, s.actual_break_minutes ?? s.break_minutes).toFixed(2)) })}</span></span>
    </li>
  );
  const list = data.data?.shifts ?? [];
  const past = list.filter((s) => s.date < today);
  const coming = list.filter((s) => s.date >= today);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('My shifts')}</h1>
          <p>{t('Set by your manager. If you can no longer work some days, update your availability.')}</p>
        </div>
        <Link className="btn" to="/me/availability">{t('Update availability')}</Link>
      </div>
      <LoadError from={[data, holidays, types]} />
      <div className="card calendar-card">
        {narrow ? (
          <>
            <MonthPicker year={year} month={month} onChange={(y, m) => setYM({ year: y, month: m })} />
            {data.loading ? <div className="loading">{t('Loading…')}</div> : (
              <>
                {data.data?.leave.map((l) => <p key={l.id} className="alert info mt">{typeName(l.leave_type)}{l.status === 'pending' && ` ${t('(pending)')}`}: {formatDay(l.start_date)}{l.end_date !== l.start_date && ` – ${formatDay(l.end_date)}`}</p>)}
                {coming.length > 0 && <ul className="people mt">{coming.map(item)}</ul>}
                {!coming.length && !data.error && <div className="empty">{past.length ? t('No more shifts this month.') : t('No shifts this month.')}</div>}
                {past.length > 0 && <details className="mt" open={!coming.length}><summary>{t('Earlier this month')} ({past.length})</summary><ul className="people">{past.map(item)}</ul></details>}
              </>
            )}
          </>
        ) : (
          <FullCalendar
            plugins={[dayGridPlugin]}
            locale={calendarLocale}
            initialView="dayGridMonth"
            headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridWeek,dayGridMonth' }}
            firstDay={1}
            height="auto"
            displayEventEnd
            eventDisplay="block"
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            events={events}
            datesSet={(arg: DatesSetArg) => setShown({ start: localYMD(arg.start), end: localYMD(arg.end) })}
          />
        )}
      </div>
    </>
  );
}
