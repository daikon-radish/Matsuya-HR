import type { DateSelectArg, DatesSetArg, EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core';
import jaLocale from '@fullcalendar/core/locales/ja';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin, { type EventResizeDoneArg } from '@fullcalendar/interaction';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ask, toast } from '../../components/dialogs';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import RosterGrid from '../../components/RosterGrid';
import ShiftModal, { draftFromShift, type ShiftDraft } from '../../components/ShiftModal';
import { useAuth } from '../../lib/auth';
import { availabilityOn, describe } from '../../lib/availability';
import { addDays, eachDay, formatDate, formatDay, formatDayShort, localHM, localYMD, shiftHours, startOfWeek, todayYMD, WEEKDAY_SHORT, weekday } from '../../lib/dates';
import { employeeColor, errorMessage, hhmm, loadHolidays, loadLeaveTypes, loadStaff, useLoad } from '../../lib/data';
import { downloadWorkbook } from '../../lib/excel';
import { getLang, inEnglish, t, tText } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import type { Availability, Away, Holiday, Shift } from '../../lib/types';

/** Calendar buttons, titles and weekdays in the chosen language */
export const calendarLocale = getLang() === 'ja' ? jaLocale : undefined;

export function shiftEvent(s: Shift, title: string, color: string): EventInput {
  const start = hhmm(s.actual_start ?? s.start_time);
  const end = hhmm(s.actual_end ?? s.end_time);
  const endDate = end <= start ? addDays(s.date, 1) : s.date;
  return {
    id: s.id,
    title,
    start: `${s.date}T${start}`,
    end: `${endDate}T${end}`,
    backgroundColor: s.status === 'absent' ? '#9ca3af' : color,
    borderColor: s.status === 'absent' ? '#9ca3af' : color,
    textColor: '#fff',
    classNames: s.status === 'absent' ? ['shift-absent'] : [],
    extendedProps: { shift: s },
  };
}

export function holidayEvents(holidays: Holiday[]): EventInput[] {
  return holidays.map((h) => ({ start: h.date, allDay: true, display: 'background', backgroundColor: '#fde68a', title: tText(h.name) }));
}

/** By person (a week's table) or the calendar, remembered by this browser. */
type Layout = 'people' | 'calendar';
const LAYOUT = 'roster-layout';

export default function Roster() {
  const { isHR } = useAuth();
  const employees = useLoad(async () => (await loadStaff(isHR)).filter((e) => e.active), [isHR]);
  const holidays = useLoad(loadHolidays, []);
  const types = useLoad(loadLeaveTypes, []);
  const availability = useLoad(async () => must(await supabase.from('availability').select('*')) as Availability[], []);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [leave, setLeave] = useState<Away[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [overlay, setOverlay] = useState('');
  const [modal, setModal] = useState<ShiftDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState('timeGridWeek');
  const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem(LAYOUT) === 'calendar' ? 'calendar' : 'people'));
  const [week, setWeek] = useState(() => startOfWeek(todayYMD()));
  const [loaded, setLoaded] = useState(false);
  const isWeek = layout === 'people' || view === 'timeGridWeek';

  // The calendar sets the dates itself; the table goes by week.
  useEffect(() => {
    if (layout === 'people') setRange({ start: week, end: addDays(week, 7) });
  }, [layout, week]);

  function choose(next: Layout) {
    localStorage.setItem(LAYOUT, next);
    if (next === 'people' && range) setWeek(startOfWeek(view === 'timeGridWeek' || view === 'timeGridDay' ? range.start : todayYMD()));
    setLayout(next);
  }

  const loadRange = useCallback(async () => {
    if (!range) return;
    try {
      const [s, l] = await Promise.all([
        supabase.from('shifts').select('*').gte('date', addDays(range.start, -1)).lt('date', range.end),
        isHR
          ? supabase.from('leave_requests').select('employee_id, start_date, end_date, leave_type').eq('status', 'approved').lte('start_date', range.end).gte('end_date', range.start)
          : supabase.rpc('leave_dates', { from_date: range.start, to_date: range.end }),
      ]);
      setShifts(must(s) as Shift[]);
      setLeave((must(l) as Away[]).map((x) => ({ ...x, leave_type: x.leave_type ?? null })));
      setLoaded(true);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [range, isHR]);

  useEffect(() => {
    loadRange();
  }, [loadRange]);

  const empList = employees.data ?? [];
  const byId = useMemo(() => new Map(empList.map((e) => [e.id, e])), [empList]);

  const events = useMemo(() => {
    const out: EventInput[] = [];
    for (const s of shifts) {
      const e = byId.get(s.employee_id);
      if (!e || hidden.has(e.id)) continue;
      out.push(shiftEvent(s, e.full_name, employeeColor(e)));
    }
    for (const l of leave) {
      const e = byId.get(l.employee_id);
      if (!e || hidden.has(e.id)) continue;
      out.push({ title: `${e.full_name} · ${l.leave_type ?? t('on leave')}`, start: l.start_date, end: addDays(l.end_date, 1), allDay: true, backgroundColor: '#e5e7eb', borderColor: '#d1d5db', textColor: '#374151', editable: false });
    }
    out.push(...holidayEvents(holidays.data ?? []));
    // Availability overlay for one employee: green = free, red = not available
    if (overlay && range) {
      for (const date of eachDay(range.start, addDays(range.end, -1))) {
        const av = availabilityOn(overlay, date, availability.data ?? []);
        if (av.status === 'unavailable') out.push({ start: date, end: addDays(date, 1), display: 'background', backgroundColor: '#ef4444', allDay: view === 'dayGridMonth' });
        if (av.status === 'available') {
          if (!av.windows.length) out.push({ start: date, end: addDays(date, 1), display: 'background', backgroundColor: '#22c55e', allDay: view === 'dayGridMonth' });
          for (const w of av.windows) {
            const endDate = w.end <= w.start ? addDays(date, 1) : date;
            out.push({ start: `${date}T${w.start}`, end: `${endDate}T${w.end}`, display: 'background', backgroundColor: '#22c55e' });
          }
          for (const b of av.blocked) out.push({ start: `${date}T${b.start}`, end: `${date}T${b.end}`, display: 'background', backgroundColor: '#ef4444' });
        }
      }
    }
    return out;
  }, [shifts, leave, byId, hidden, holidays.data, overlay, range, availability.data, view]);

  function onDates(arg: DatesSetArg) {
    setView(arg.view.type);
    setRange({ start: localYMD(arg.start), end: localYMD(arg.end) });
  }

  const addShift = (employee_id: string, date: string, start_time = '10:00', end_time = '18:00') =>
    setModal({ employee_id, date, start_time, end_time, break_minutes: 60, actual_start: '', actual_end: '', actual_break_minutes: '', status: 'scheduled', day_type: 'auto', note: '' });

  function onSelect(arg: DateSelectArg) {
    if (arg.allDay) addShift(overlay, localYMD(arg.start));
    else addShift(overlay, localYMD(arg.start), localHM(arg.start), localHM(arg.end));
  }

  function onClick(arg: EventClickArg) {
    const s = arg.event.extendedProps.shift as Shift | undefined;
    if (s) setModal(draftFromShift(s));
  }

  async function onMove(arg: EventDropArg | EventResizeDoneArg) {
    const s = arg.event.extendedProps.shift as Shift | undefined;
    if (!s || !arg.event.start || !arg.event.end) return arg.revert();
    try {
      must(
        await supabase
          .from('shifts')
          .update({ date: localYMD(arg.event.start), start_time: localHM(arg.event.start), end_time: localHM(arg.event.end), actual_start: null, actual_end: null })
          .eq('id', s.id),
      );
      // Easy to do by accident, so it can be taken back.
      toast(t('Shift moved to {when}', { when: `${formatDayShort(localYMD(arg.event.start))}, ${localHM(arg.event.start)}–${localHM(arg.event.end)}` }), async () => {
        must(await supabase.from('shifts').update({ date: s.date, start_time: s.start_time, end_time: s.end_time, actual_start: s.actual_start, actual_end: s.actual_end }).eq('id', s.id));
        loadRange();
      });
      loadRange();
    } catch (err) {
      arg.revert();
      setError(errorMessage(err));
    }
  }

  async function copyPreviousWeek() {
    if (!range || !isWeek) return;
    setError(null);
    const prevStart = addDays(range.start, -7);
    try {
      const [p, c] = await Promise.all([
        supabase.from('shifts').select('*').gte('date', prevStart).lt('date', range.start),
        supabase.from('shifts').select('employee_id, date, start_time').gte('date', range.start).lt('date', range.end),
      ]);
      const prev = must(p) as Shift[];
      if (!prev.length) return setError(t('No shifts in the previous week to copy.'));
      // Skip shifts already in this week (e.g. from "Repeat weekly"), so nobody is booked twice.
      const key = (s: Pick<Shift, 'employee_id' | 'date' | 'start_time'>) => `${s.employee_id}|${s.date}|${hhmm(s.start_time)}`;
      const existing = new Set((must(c) as Shift[]).map(key));
      const toCopy = prev.filter((s) => !existing.has(key({ ...s, date: addDays(s.date, 7) })));
      if (!toCopy.length) return setError(t('Every shift from the previous week is already in this week.'));
      const skipped = prev.length - toCopy.length;
      const msg = t('Copy {n} shift(s) from the week of {date} into this week?', { n: toCopy.length, date: formatDate(prevStart) }) + (skipped ? ` ${t('{n} already here will be skipped.', { n: skipped })}` : '');
      if (!(await ask(msg, t('Copy shifts')))) return;
      const rows = toCopy.map((s) => ({
        employee_id: s.employee_id,
        date: addDays(s.date, 7),
        start_time: s.start_time,
        end_time: s.end_time,
        break_minutes: s.break_minutes,
        status: 'scheduled',
        day_type: s.day_type,
        note: s.note,
      }));
      const added = must(await supabase.from('shifts').insert(rows).select('id')) as { id: string }[];
      toast(t('{n} shift(s) copied', { n: added.length }), async () => {
        must(await supabase.from('shifts').delete().in('id', added.map((x) => x.id)));
        loadRange();
      });
      loadRange();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function exportExcel() {
    if (!range) return;
    const days = eachDay(range.start, addDays(range.end, -1));
    const head = ['Employee', ...days.map((d) => `${WEEKDAY_SHORT[weekday(d)]} ${formatDate(d)}`), 'Total hours'];
    const rosterRows = empList.map((e) => {
      let total = 0;
      const cells = days.map((d) => {
        const mine = shifts.filter((s) => s.employee_id === e.id && s.date === d && s.status !== 'absent');
        const onLeave = leave.find((l) => l.employee_id === e.id && l.start_date <= d && l.end_date >= d);
        mine.forEach((s) => (total += shiftHours(s.start_time, s.end_time, s.break_minutes)));
        if (mine.length) return mine.map((s) => `${hhmm(s.start_time)}–${hhmm(s.end_time)}`).join(', ');
        return onLeave ? onLeave.leave_type ?? 'On leave' : '';
      });
      return [e.full_name, ...cells, Number(total.toFixed(2))];
    });
    const availRows = empList.map((e) => [
      e.full_name,
      ...days.map((d) => {
        const av = availabilityOn(e.id, d, availability.data ?? []);
        return av.status === 'unknown' ? '' : describe(av).replace('Available ', '');
      }),
    ]);
    const weeklyRows = empList.map((e) => [
      e.full_name,
      ...[1, 2, 3, 4, 5, 6, 0].map((wd) => {
        const rows = (availability.data ?? []).filter((a) => a.employee_id === e.id && a.weekday === wd && a.available);
        return rows.map((a) => (a.start_time ? `${hhmm(a.start_time)}–${hhmm(a.end_time)}` : 'All day')).join(', ');
      }),
    ]);
    const widths = [24, ...days.map(() => 16), 10];
    downloadWorkbook(`Roster ${range.start} to ${addDays(range.end, -1)}.xlsx`, [
      { name: 'Roster', rows: [head, ...rosterRows], widths },
      { name: 'Availability (these dates)', rows: [head.slice(0, -1), ...availRows], widths },
      { name: 'Weekly availability', rows: [['Employee', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], ...weeklyRows], widths: [24, 14, 14, 14, 14, 14, 14, 14] },
    ]);
  }

  const toggle = (id: string) =>
    setHidden((h) => {
      const n = new Set(h);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Roster')}</h1>
          <p>{layout === 'people' ? t('Who works when. Click a shift to change it, or an empty space to add one.') : t('Drag across the calendar to add a shift. Drag a shift to move it.')}</p>
        </div>
        <div className="row">
          {isWeek && <button className="btn" onClick={copyPreviousWeek}>{t('Copy last week')}</button>}
          <button className="btn" onClick={() => inEnglish(exportExcel)}>{t('Export to Excel')}</button>
          <button className="btn btn-primary" onClick={() => addShift('', range && todayYMD() >= range.start && todayYMD() < range.end ? todayYMD() : range?.start ?? todayYMD())}><Icon name="plus" /> {t('Add shift')}</button>
        </div>
      </div>
      <LoadError from={[employees, holidays, availability]} />
      {error && <div className="alert error row" role="alert"><span>{error}</span><button className="btn btn-sm" onClick={() => setError(null)}>{t('Close')}</button></div>}
      <div className="card calendar-card">
        <div className="row mb roster-tools">
          {layout === 'people' && (
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <button type="button" className="btn btn-icon" aria-label={t('Previous week')} onClick={() => setWeek(addDays(week, -7))}><Icon name="left" /></button>
              <strong className="week-title" aria-live="polite">{formatDayShort(week)} – {formatDay(addDays(week, 6))}</strong>
              <button type="button" className="btn btn-icon" aria-label={t('Next week')} onClick={() => setWeek(addDays(week, 7))}><Icon name="chevron" /></button>
              {week !== startOfWeek(todayYMD()) && <button type="button" className="btn" onClick={() => setWeek(startOfWeek(todayYMD()))}>{t('This week')}</button>}
            </div>
          )}
          <div className="segmented" role="group" aria-label={t('Layout')} style={{ marginLeft: 'auto' }}>
            <button type="button" aria-pressed={layout === 'people'} onClick={() => choose('people')}>{t('By person')}</button>
            <button type="button" aria-pressed={layout === 'calendar'} onClick={() => choose('calendar')}>{t('Calendar')}</button>
          </div>
        </div>
        {layout === 'people' && (!loaded || !employees.data ? (
          !error && !employees.error && <div className="loading">{t('Loading…')}</div>
        ) : empList.length ? (
          <RosterGrid days={eachDay(week, addDays(week, 6))} employees={empList} shifts={shifts} leave={leave.map((l) => ({ ...l, leave_type: tText(types.data?.find((x) => x.code === l.leave_type)?.name ?? l.leave_type ?? '') || null }))} availability={availability.data ?? []} holidays={holidays.data ?? []} onAdd={addShift} onOpen={(x) => setModal(draftFromShift(x))} />
        ) : (
          <div className="empty">{t('No employees yet.')}</div>
        ))}
        {layout === 'calendar' && <>
        <div className="row mb" style={{ justifyContent: 'space-between' }}>
          <div className="legend" role="group" aria-label={t('Show/hide')}>
            {empList.map((e) => (
              <button key={e.id} type="button" aria-pressed={!hidden.has(e.id)} className={hidden.has(e.id) ? 'off' : ''} onClick={() => toggle(e.id)} title={t('Show/hide')}>
                <span className="dot" style={{ background: employeeColor(e) }} />
                {e.full_name}
              </button>
            ))}
          </div>
          <label className="field" style={{ width: 240 }}>
            {t('Show availability for')}
            <select value={overlay} onChange={(e) => setOverlay(e.target.value)}>
              <option value="">{t('Nobody')}</option>
              {empList.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </select>
          </label>
        </div>
        <FullCalendar
          plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
          locale={calendarLocale}
          initialView={window.innerWidth < 700 ? 'timeGridDay' : 'timeGridWeek'}
          initialDate={week}
          slotEventOverlap={false}
          headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridDay,timeGridWeek,dayGridMonth' }}
          firstDay={1}
          height="auto"
          slotMinTime="06:00:00"
          slotMaxTime="24:00:00"
          scrollTime="09:00:00"
          allDaySlot
          nowIndicator
          selectable
          selectMirror
          editable
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          events={events}
          datesSet={onDates}
          select={onSelect}
          eventClick={onClick}
          eventDrop={onMove}
          eventResize={onMove}
        />
        </>}
      </div>
      {modal && (
        <ShiftModal
          initial={modal}
          employees={empList}
          canDelete={isHR || modal.status === 'scheduled'}
          availability={availability.data ?? []}
          leave={leave}
          shifts={shifts}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            loadRange();
          }}
        />
      )}
    </>
  );
}
