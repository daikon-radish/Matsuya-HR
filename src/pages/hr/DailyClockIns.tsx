import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ask, toast } from '../../components/dialogs';
import Icon from '../../components/Icon';
import LoadError from '../../components/LoadError';
import PunchRows from '../../components/PunchRows';
import { useAuth } from '../../lib/auth';
import { addPunch, buildDays, CLOCK_NOTE, dayMinutes, isClockExport, isEdited, mergeUpload, nameKey, needsWork, parseMachineRows, removePunch, summarise, type ClockDay } from '../../lib/clock';
import { clearDraft, loadDraft, saveDraft } from '../../lib/clockDraft';
import { addDays, formatDate, formatDayShort } from '../../lib/dates';
import { errorMessage, hhmm, loadStaff, useLoad } from '../../lib/data';
import { readSheets } from '../../lib/excel';
import { bold, getLang, t, tFilled, tText } from '../../lib/i18n';
import { must, supabase } from '../../lib/supabase';
import type { Shift, Staff } from '../../lib/types';

/** Clock ID → employee id, or 'ignore' for IDs that aren't staff (e.g. a shared cashier login). Kept in settings. */
type ClockMap = Record<string, string>;
const IGNORE = 'ignore';
/** Roster differences bigger than this are pointed out. */
const ROSTER_TOLERANCE_MIN = 30;
/** How long finished days are remembered, in case a later file adds a punch to them (e.g. a late closing). */
const KEEP_DAYS = 7;

const rangeText = ([from, to]: string[]) => {
  if (from === to) return formatDate(from);
  // Japanese dates start with the year, so it isn't repeated: 2026年11月2日～11月3日
  if (getLang() === 'ja') return `${formatDate(from)}～${from.slice(0, 4) === to.slice(0, 4) ? formatDate(to).slice(5) : formatDate(to)}`;
  return `${formatDate(from)} – ${formatDate(to)}`;
};
/** Notes are kept in English with the day's punches, and translated when shown. */
const clockNote = (note: string) => tFilled(note, ['Double tap at {time} ignored']);
const rangeOf = (days: ClockDay[]): [string, string] => {
  const ds = days.map((d) => d.date).sort();
  return [ds[0], ds[ds.length - 1]];
};
const fetchShifts = async ([from, to]: [string, string]) => must(await supabase.from('shifts').select('*').gte('date', from).lte('date', to)) as Shift[];

/** The hours a shift is paid on, to tell whether this page's hours are already in the timesheet. */
const paidTimes = (s: Shift) =>
  s.actual_start && s.actual_end
    ? `${hhmm(s.actual_start)}|${hhmm(s.actual_end)}|${s.actual_break_minutes ?? s.break_minutes}`
    : `${hhmm(s.start_time)}|${hhmm(s.end_time)}|${s.break_minutes}`;

export default function DailyClockIns() {
  const { session, isHR } = useAuth();
  const userId = session!.user.id;
  const employees = useLoad(() => loadStaff(isHR), [isHR]);
  const saved = useLoad(async () => {
    const rows = must(await supabase.from('settings').select('value').eq('key', 'clock_ids')) as { value: ClockMap }[];
    return rows[0]?.value ?? {};
  }, []);
  const [map, setMap] = useState<ClockMap | null>(null);
  const clockMap = map ?? saved.data ?? {};
  // Work in progress is saved as you go, and picked up again when the page is reopened.
  const [draft] = useState(() => loadDraft(userId));
  const [days, setDays] = useState<ClockDay[] | null>(draft?.days ?? null);
  const [file, setFile] = useState(draft?.file ?? '');
  const [savedAt, setSavedAt] = useState<string | null>(draft?.savedAt ?? null);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [onlyToCheck, setOnlyToCheck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const empList = employees.data ?? [];
  const byId = useMemo(() => new Map(empList.map((e) => [e.id, e])), [empList]);

  // Which employee each clock ID is: a match HR saved, else the same name (any word order), else the same employee code.
  const employeeFor = (clockId: string, name: string): Staff | 'ignore' | undefined => {
    const m = clockMap[clockId];
    if (m === IGNORE) return IGNORE;
    if (m && byId.has(m)) return byId.get(m);
    return empList.find((e) => nameKey(e.full_name) === nameKey(name)) ?? empList.find((e) => e.emp_code === clockId);
  };

  const range = useMemo(() => (days?.length ? rangeOf(days) : null), [days]);

  useEffect(() => {
    if (draft) fetchShifts(rangeOf(draft.days)).then(setShifts).catch((err) => setError(errorMessage(err)));
  }, [draft]);

  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) firstRender.current = false;
    else if (days) setSavedAt(saveDraft(userId, file, days));
  }, [userId, days, file]);

  // A time still being typed when the window is closed counts too.
  useEffect(() => {
    const finish = () => (document.activeElement as HTMLElement | null)?.blur();
    window.addEventListener('pagehide', finish);
    return () => window.removeEventListener('pagehide', finish);
  }, []);

  // The shift a day updates: the rostered one, or one an earlier upload added (so uploading again doesn't double up).
  const shiftsFor = (emp: Staff | 'ignore' | undefined, date: string) =>
    emp && emp !== IGNORE ? shifts.filter((s) => s.employee_id === emp.id && s.date === date) : [];

  async function onFile(upload: File) {
    setError(null);
    setDone(null);
    try {
      const sheets = await readSheets(upload);
      const sheet = sheets.find((s) => s.rows.length && isClockExport(s.rows[0]));
      if (!sheet) throw new Error(t('This doesn\'t look like the time clock\'s export: there are no "Punch In" and "Punch Out" columns.'));
      const fresh = buildDays(parseMachineRows(sheet.rows));
      if (!fresh.length) throw new Error(t('No punches found in that file.'));
      const keepFrom = addDays(rangeOf(fresh)[0], -KEEP_DAYS);
      const list = mergeUpload(rows.filter((r) => !r.saved || r.d.date >= keepFrom).map((r) => r.d), fresh);
      setShifts(await fetchShifts(rangeOf(list)));
      setDays(list);
      setFile(upload.name);
      setClosed(new Set());
    } catch (err) {
      setError(t("Couldn't read that file: {error}", { error: errorMessage(err) }));
    }
  }

  async function saveMatch(clockId: string, value: string) {
    const next = { ...clockMap, [clockId]: value };
    if (!value) delete next[clockId];
    setMap(next);
    try {
      must(await supabase.from('settings').upsert({ key: 'clock_ids', value: next }));
      if (value) toast(t('Saved. This name will be matched next time too.'));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function startOver() {
    const lost = rows.filter((r) => isEdited(r.d) && !r.saved).length;
    if (!(await ask(lost ? t("Clear this page? {n} day(s) you fixed haven't been added to timesheets yet and will be lost.", { n: lost }) : t('Clear this page? Hours already in timesheets stay there.'), t('Clear this page'), { danger: lost > 0 }))) return;
    clearDraft(userId);
    setDays(null);
    setFile('');
    setSavedAt(null);
    setDone(null);
    setError(null);
  }

  const update = (key: string, change: (d: ClockDay) => ClockDay) => {
    setDone(null);
    setDays((ds) => ds && ds.map((d) => (d.key === key ? change(d) : d)));
  };
  const toggle = (key: string) =>
    setClosed((c) => {
      const next = new Set(c);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const seen = new Set<string>();
  const rows = (days ?? []).map((d) => {
    const s = summarise(d);
    const emp = employeeFor(d.clockId, d.name);
    // Two clock IDs matched to one person: adding both would pay the day twice.
    const personDay = emp && emp !== IGNORE ? `${emp.id}|${d.date}` : d.key;
    const twice = seen.has(personDay);
    seen.add(personDay);
    const onDay = shiftsFor(emp, d.date);
    const existing = onDay[0];
    const roster = existing?.note === CLOCK_NOTE ? undefined : existing;
    const saved = s.ready && !twice && existing?.status === 'worked' && paidTimes(existing) === `${s.start}|${s.end}|${s.breakMinutes}`;
    const notes = d.notes.map(clockNote);
    if (d.removed.length) notes.push(t('Taken out: {times}', { times: d.removed.join(', ') }));
    if (roster && s.start && s.end) {
      const off = (a: string, b: string) => Math.abs(dayMinutes(a) - dayMinutes(b)) > ROSTER_TOLERANCE_MIN;
      if (off(s.start, hhmm(roster.start_time)) || off(s.end, hhmm(roster.end_time))) notes.push(t('Rostered {hours}', { hours: `${hhmm(roster.start_time)}–${hhmm(roster.end_time)}` }));
    }
    if (twice) notes.push(t("Same person twice this day, so this row won't be added. Add its times to the other row."));
    else if (emp && emp !== IGNORE && !existing) notes.push(t('Not on the roster'));
    if (onDay.length > 1) notes.push(t('{n} shifts in timesheets this day: check for double pay', { n: onDay.length }));
    else if (existing && !roster && !saved && !twice) notes.push(t('Already in timesheets with other hours; adding updates it'));
    return { d, s, emp, roster, existing, saved, twice, notes };
  });
  const unmatched = [...new Map(rows.filter((r) => !r.emp).map((r) => [r.d.clockId, r.d.name])).entries()];
  // Finished days from earlier uploads are kept out of the way.
  const current = rows.filter((r) => r.emp !== IGNORE && !(r.d.earlier && (r.saved || !r.s.punches.length)));
  // Days that came in with a problem go first, and stay there once fixed so nothing jumps while you type.
  const hadProblem = (d: ClockDay) => Boolean(summarise({ ...d, added: [], removed: [], checked: false }).issue);
  // Flagged days stay listed once checked, so a row doesn't vanish while you're still fixing it.
  const shown = current.filter((r) => !onlyToCheck || r.s.issue || isEdited(r.d));
  const groups = [
    { title: t('Check these first'), rows: shown.filter((r) => hadProblem(r.d)) },
    { title: t('Nothing missing'), rows: shown.filter((r) => !hadProblem(r.d)) },
  ].filter((g) => g.rows.length);
  const toCheck = current.filter((r) => needsWork(r.s)).length;
  const applicable = rows.filter((r) => r.emp && r.emp !== IGNORE && r.s.ready && !r.saved && !r.twice);
  const savedCount = current.filter((r) => r.saved).length;
  const toFix = toCheck + unmatched.length;
  const finished = !toFix && !applicable.length;
  const allClosed = shown.length > 0 && shown.every((r) => closed.has(r.d.key));


  async function apply() {
    const skipped = rows.filter((r) => r.emp !== IGNORE && !(r.emp && r.s.ready)).length;
    const left = skipped ? t("{n} day(s) still need a missing time or a name match. They'll stay here until they're done.", { n: skipped }) : '';
    if (!(await ask(`${t('Add the hours for {n} day(s) to the timesheets?', { n: applicable.length })}\n${left}`, t('Add to timesheets')))) return;
    setBusy(true);
    setError(null);
    try {
      const inserts = [];
      let updated = 0;
      for (const { d, s, emp, existing } of applicable) {
        if (existing) {
          // A rostered shift keeps its planned times; one this page added simply takes the new ones.
          const hours = existing.note === CLOCK_NOTE
            ? { start_time: s.start, end_time: s.end, break_minutes: s.breakMinutes, actual_start: null, actual_end: null, actual_break_minutes: null }
            : { actual_start: s.start, actual_end: s.end, actual_break_minutes: s.breakMinutes };
          must(await supabase.from('shifts').update({ ...hours, status: 'worked' }).eq('id', existing.id));
          updated++;
        } else {
          inserts.push({ employee_id: (emp as Staff).id, date: d.date, start_time: s.start, end_time: s.end, break_minutes: s.breakMinutes, status: 'worked', note: CLOCK_NOTE });
        }
      }
      if (inserts.length) must(await supabase.from('shifts').insert(inserts));
      // Re-read so applying twice updates these shifts instead of adding them again.
      setShifts(await fetchShifts(range!));
      setDone(`${t('{n} day(s) added to timesheets.', { n: updated + inserts.length })} ${left}`.trim());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  const steps = [
    { title: t('Upload the file'), note: days ? file : '', done: Boolean(days) },
    { title: t('Fill in what\'s missing'), note: toFix ? t('{n} left to fix', { n: toFix }) : t('Nothing missing'), done: !toFix },
    { title: t('Add to timesheets'), note: applicable.length ? t('{n} day(s) ready', { n: applicable.length }) : finished && days ? t('All done') : '', done: finished },
  ];
  const at = steps.findIndex((x) => !x.done);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('Daily clock-ins')}</h1>
          <p>{t("Upload the time clock's file, fill in any missing times, then add the hours to timesheets.")}</p>
        </div>
        <div className="row">
          {days && <button className="btn btn-ghost" onClick={startOver}>{t('Start over')}</button>}
          {/* Once a file is in, adding the hours is the main thing to do, so this steps back. */}
          {days && <button className={`btn ${finished ? 'btn-primary' : ''}`} onClick={() => fileRef.current?.click()}><Icon name="upload" /> {t('Upload next file')}</button>}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden aria-label={t('Upload clock-ins')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        </div>
      </div>
      <LoadError from={[employees, saved]} />
      {error && <div className="alert error" role="alert">{error}</div>}
      {done && <div className="alert ok row" role="status"><span>{done}</span><Link to="/hr/timesheets">{t('See them in Timesheets')}</Link></div>}

      {!days && (
        <div className="card upload-card">
          <Icon name="clock" size={40} />
          <h2>{t("Upload yesterday's punches")}</h2>
          <p className="muted">{t('Export the file from the time clock and upload it as it is.')}</p>
          <button className="btn btn-primary btn-big" onClick={() => fileRef.current?.click()}><Icon name="upload" /> {t('Upload clock-ins')}</button>
          <ol className="how">
            <li>{bold(t("Each morning, export **yesterday's** punches from the time clock and upload the file as it is."))}</li>
            <li>{t('Where a punch is missing, type the time in. Start, end and break are worked out for you.')}</li>
            <li>{bold(t("Click **Add to timesheets**. Days you can't finish yet stay here until you can."))}</li>
          </ol>
        </div>
      )}

      {days && range && (
        <>
          <ol className="steps" aria-label={t('Progress')}>
            {steps.map((x, i) => (
              <li key={x.title} className={x.done ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
                <span className="mark">{x.done ? <Icon name="check" size={14} /> : i + 1}</span>
                <span><strong>{x.title}</strong>{x.note && <small>{x.note}</small>}</span>
              </li>
            ))}
          </ol>
          <p className="muted small">
            {t('{dates} · {staff} staff · {days} day(s)', { dates: rangeText(current.length ? rangeOf(current.map((r) => r.d)) : range), staff: new Set(current.map((r) => r.d.clockId)).size, days: current.length })}
            {' · '}
            {savedAt
              ? t('✓ Saved on this computer {time}. You can close this page and come back.', { time: new Date(savedAt).toLocaleString(getLang() === 'ja' ? 'ja-JP' : 'en-SG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) })
              : <span style={{ color: 'var(--danger)' }}>{t("This browser isn't letting the page save your work, so finish and add the hours before closing it.")}</span>}
          </p>

          {unmatched.length > 0 && (
            <div className="card mb attention">
              <h2>{t('Who is this?')}</h2>
              <p className="muted">
                {t("These names on the time clock don't match anyone in Employees, so their hours can't be added yet. Choose who each one is (it's remembered for next time).")}{' '}
                {isHR ? t('If someone is new, add them as an employee first.') : t('If someone is new, ask HR to add them as an employee first.')}
              </p>
              {unmatched.map(([id, name]) => (
                <label key={id} className="match">
                  <span><strong>{name}</strong> <span className="muted small">{t('Clock ID')} {id}</span></span>
                  <select value={clockMap[id] ?? ''} onChange={(e) => saveMatch(id, e.target.value)}>
                    <option value="">{t('Choose…')}</option>
                    {empList.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                    <option value={IGNORE}>{t('Not staff: ignore these punches')}</option>
                  </select>
                </label>
              ))}
            </div>
          )}

          <div className="card">
            <div className="row clock-tools">
              <label className="check"><input type="checkbox" checked={onlyToCheck} onChange={(e) => setOnlyToCheck(e.target.checked)} /> {t('Only show flagged days')}</label>
              <button className="btn btn-ghost btn-sm" onClick={() => setClosed(allClosed ? new Set() : new Set(shown.map((r) => r.d.key)))}>{allClosed ? t('Show all punches') : t('Hide all punches')}</button>
            </div>
            <div className="table-wrap">
              <table className="table clock-table">
                <thead>
                  <tr><th>{t('Staff')}</th><th>{t('Date')}</th><th style={{ width: 144 }}>{t('Start')}</th><th style={{ width: 144 }}>{t('End')}</th><th className="num" style={{ width: 90 }}>{t('Break')}</th><th className="num" style={{ width: 80 }}>{t('Hours')}</th><th style={{ width: 210 }}>{t('Check')}</th></tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.title}>
                    {groups.length > 1 && <tr className="group"><th colSpan={7} scope="rowgroup">{g.title} <span className="muted">({g.rows.length})</span></th></tr>}
                    {g.rows.map(({ d, s, emp, saved, notes }) => {
                      const open = !closed.has(d.key);
                      const name = emp && emp !== IGNORE ? emp.full_name : d.name;
                      return (
                        <Fragment key={d.key}>
                          <tr className={`day-row${open ? ' open' : s.ready ? '' : ' flag'}`}>
                            <td className="who">
                              <button type="button" className="day-toggle" aria-expanded={open} aria-label={t(open ? 'Hide punches for {who}' : 'Show punches for {who}', { who: `${name}, ${formatDayShort(d.date)}` })} onClick={() => toggle(d.key)}>
                                <span className="chevron"><Icon name="chevron" size={14} /></span> {name}
                              </button>
                              {!emp && <span className="badge danger" style={{ marginLeft: 6 }}>{t('not matched')}</span>}
                            </td>
                            <td className="nowrap when">{formatDayShort(d.date)}</td>
                            <td className="wide-only">{s.punches[0]?.time}</td>
                            <td className="wide-only">{s.end}</td>
                            <td className="num" data-label={t('Break')}>{s.breakMinutes != null && t('{n} min', { n: s.breakMinutes })}</td>
                            <td className="num" data-label={t('Hours')}>{s.hours != null && <strong>{s.hours.toFixed(2)}</strong>}</td>
                            <td className="small checks">
                              {saved && <div className="saved"><Icon name="check" size={14} /> {t('In timesheets')}</div>}
                              {s.missing
                                ? <span className="badge warn"><Icon name="warn" size={12} /> {t('Missing')}</span>
                                : s.issue && <div style={{ color: needsWork(s) ? 'var(--warn)' : 'var(--muted)' }}>{tText(s.issue)}</div>}
                              {s.long && (
                                <label className="check small"><input type="checkbox" checked={d.checked} onChange={(e) => update(d.key, (x) => ({ ...x, checked: e.target.checked }))} /> {t('These hours are right')}</label>
                              )}
                              {notes.map((x) => <div key={x} className="muted">{x}</div>)}
                            </td>
                          </tr>
                          {open && (
                            <PunchRows
                              label={`${name}, ${formatDayShort(d.date)}`}
                              day={d}
                              summary={s}
                              onAdd={(time) => update(d.key, (x) => addPunch(x, time))}
                              onChange={(from, to) => update(d.key, (x) => addPunch(removePunch(x, from), to))}
                              onRemove={(time) => update(d.key, (x) => removePunch(x, time))}
                              onUndo={() => update(d.key, (x) => ({ ...x, added: [], removed: [], checked: false }))}
                            />
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                ))}
              </table>
              {!shown.length && <div className="empty">{t('No flagged days.')}</div>}
            </div>
          </div>

          <details className="mt small muted">
            <summary>{t('How are the hours worked out?')}</summary>
            <p>{t('Your work is saved as you go, so you can close this page and come back to it on this computer. The time clock\'s own "Work Time" figures aren\'t used: they run 1–2½ hours under the punch times. Hours here come from the punches themselves, and the gaps between punches on the same day count as unpaid breaks.')}</p>
            <p>{t('Days that match a rostered shift fill in its actual hours and mark it worked. Other days are added as worked shifts. You can upload the same days again: times you typed in are kept, and shifts are updated rather than added twice.')}</p>
          </details>

          {applicable.length > 0 && (
            <div className="action-bar">
              <span>
                <strong>{t('{n} day(s) ready', { n: applicable.length })}</strong>
                {toFix > 0 && <span className="muted"> · {t('{n} left to fix', { n: toFix })}</span>}
                {savedCount > 0 && <span className="muted"> · {t('{n} already in timesheets', { n: savedCount })}</span>}
              </span>
              <button className="btn btn-primary" onClick={apply} disabled={busy}>{busy ? t('Adding…') : t('Add {n} day(s) to timesheets', { n: applicable.length })}</button>
            </div>
          )}
        </>
      )}
    </>
  );
}
