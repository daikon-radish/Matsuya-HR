// Turns the outlet time clock's export into one row per person per working day.
//
// The machine pairs punches strictly in order, so one missed punch shifts every later pair
// (we saw "shifts" of 20–75 hours), and its own "Work Time" figure runs 1–2.6 h under the
// punch times with no consistent rule. So we ignore both and rebuild from the raw punch times.
import { addDays, timeToMinutes, type YMD } from './dates';
import { parseDateCell, parseTimeCell } from './excel';

/** Punches before this time belong to the previous working day (late closings). */
export const DAY_CUTOFF = '05:00';
/** Punches closer together than this are treated as a double tap. */
const DOUBLE_TAP_MINUTES = 2;
const LONG_DAY_HOURS = 12;

export interface Punch {
  clockId: string;
  name: string;
  /** Local wall-clock time, 'YYYY-MM-DD HH:MM' */
  at: string;
}

/** One person's working day. Start, end, break and hours all come from the punches (see summarise). */
export interface ClockDay {
  key: string;
  clockId: string;
  name: string;
  /** Working day the punches belong to */
  date: YMD;
  /** What the time clock recorded, 'HH:MM' in order, double taps dropped. Never edited, so changes can be undone. */
  clocked: string[];
  /** Times a person typed in */
  added: string[];
  /** Clock punches a person took out */
  removed: string[];
  /** Things worth knowing that don't block (e.g. a double tap was dropped) */
  notes: string[];
  /** Someone confirmed an unusually long day is right */
  checked: boolean;
  /** From an upload before the latest one */
  earlier?: boolean;
}

export interface DaySummary {
  punches: { time: string; added: boolean }[];
  /** Null until every punch has its pair */
  start: string | null;
  end: string | null;
  breakMinutes: number | null;
  hours: number | null;
  /** An odd number of punches: one still has to be typed in */
  missing: boolean;
  /** Over the long-day limit: needs a tick rather than a time */
  long: boolean;
  issue: string | null;
  ready: boolean;
}

/** Excel serial number or text → 'YYYY-MM-DD HH:MM', or null for '--', 'Error' and blanks. */
export function parseStamp(v: unknown): string | null {
  if (typeof v === 'number' && v > 1) {
    const ms = Math.round(v * 1440) * 60000 - 25569 * 86400000;
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
  if (typeof v !== 'string') return null;
  // '2026-11-04 08:56', '04/11/2026 8:56:00 PM' and the like
  const m = v.trim().match(/^(\S+)[ T]+(\d{1,2}:\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (!m) return null;
  const date = parseDateCell(m[1]);
  const time = parseTimeCell(m[3] ? `${m[2]} ${m[3]}` : m[2]);
  return date && time ? `${date} ${time}` : null;
}

const toMinutes = (stamp: string) => Date.UTC(+stamp.slice(0, 4), +stamp.slice(5, 7) - 1, +stamp.slice(8, 10)) / 60000 + timeToMinutes(stamp.slice(11));

/** Name as a comparison key, so "Tan Wei Ling", "tan  wei-ling" and "Wei Ling Tan" all match. */
export function nameKey(name: string | null | undefined): string {
  return (name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean).sort().join(' ');
}

/** Note put on shifts this page adds, so later uploads can tell them apart from the roster. */
export const CLOCK_NOTE = 'From clock-in file';

/** Working day for a punch: before 05:00 counts as the previous day. */
export function workingDay(stamp: string): YMD {
  const date = stamp.slice(0, 10);
  return stamp.slice(11) < DAY_CUTOFF ? addDays(date, -1) : date;
}

/** Minutes into the working day, so 00:30 after a late closing sorts after 23:00. */
export const dayMinutes = (t: string) => timeToMinutes(t) + (t < DAY_CUTOFF ? 1440 : 0);
const byTime = (a: string, b: string) => dayMinutes(a) - dayMinutes(b);

/** Is this header row the time clock's export? */
export function isClockExport(header: unknown[]): boolean {
  const h = header.map((x) => String(x ?? ''));
  return h.some((x) => /punch\s*in/i.test(x)) && h.some((x) => /punch\s*out/i.test(x));
}

/** Rows of the machine export (first row = header) → every punch, in and out alike. */
export function parseMachineRows(rows: unknown[][]): Punch[] {
  const header = rows[0].map((x) => String(x ?? '').toLowerCase());
  const col = (re: RegExp) => header.findIndex((x) => re.test(x));
  const cId = col(/employee\s*id|^id$/), cName = col(/staff|name/), cIn = col(/punch\s*in/), cOut = col(/punch\s*out/);
  const punches: Punch[] = [];
  for (const r of rows.slice(1)) {
    const clockId = String(r[cId] ?? '').trim();
    if (!clockId) continue;
    const name = String(r[cName] ?? '').replace(/\s+/g, ' ').trim();
    for (const c of [cIn, cOut]) {
      const at = parseStamp(r[c]);
      if (at) punches.push({ clockId, name, at });
    }
  }
  return punches;
}

/** Work a day out from its punches: pairs are work, the gaps between pairs are unpaid breaks. */
export function summarise(d: ClockDay): DaySummary {
  const punches = [...d.clocked.filter((t) => !d.removed.includes(t)).map((time) => ({ time, added: false })), ...d.added.map((time) => ({ time, added: true }))]
    .sort((a, b) => byTime(a.time, b.time));
  const n = punches.length;
  if (n === 0 || n % 2) {
    const issue = n === 0 ? 'All punches taken out: nothing will be added' : 'Missing';
    return { punches, start: null, end: null, breakMinutes: null, hours: null, missing: n > 0, long: false, issue, ready: false };
  }
  const mins = punches.map((p) => dayMinutes(p.time));
  let breakMinutes = 0;
  for (let i = 2; i < n; i += 2) breakMinutes += mins[i] - mins[i - 1];
  const hours = (mins[n - 1] - mins[0] - breakMinutes) / 60;
  const long = hours > LONG_DAY_HOURS;
  return {
    punches, start: punches[0].time, end: punches[n - 1].time, breakMinutes, hours, missing: false, long,
    issue: long ? `Over ${LONG_DAY_HOURS} hours` : null, ready: !long || d.checked,
  };
}

/** Still waiting for someone: a missing time, or a long day to confirm. A day emptied on purpose isn't. */
export const needsWork = (s: DaySummary) => !s.ready && s.punches.length > 0;

// ---- Edits ----

export const isEdited = (d: ClockDay) => d.added.length > 0 || d.removed.length > 0;

export function addPunch(d: ClockDay, time: string): ClockDay {
  if (d.removed.includes(time)) return { ...d, removed: d.removed.filter((t) => t !== time), checked: false };
  if (d.clocked.includes(time) || d.added.includes(time)) return d;
  return { ...d, added: [...d.added, time].sort(byTime), checked: false };
}

export function removePunch(d: ClockDay, time: string): ClockDay {
  if (d.added.includes(time)) return { ...d, added: d.added.filter((t) => t !== time), checked: false };
  return { ...d, removed: [...d.removed, time].sort(byTime), checked: false };
}

/** Group punches into working days and drop double taps. */
export function buildDays(punches: Punch[]): ClockDay[] {
  const groups = new Map<string, Punch[]>();
  for (const p of punches) {
    const key = `${p.clockId}|${workingDay(p.at)}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(p);
  }
  const days: ClockDay[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.at.localeCompare(b.at));
    const notes: string[] = [];
    const kept: Punch[] = [];
    for (const p of list) {
      const prev = kept[kept.length - 1];
      if (prev && toMinutes(p.at) - toMinutes(prev.at) < DOUBLE_TAP_MINUTES) notes.push(`Double tap at ${p.at.slice(11)} ignored`);
      else kept.push(p);
    }
    const [clockId, date] = key.split('|');
    days.push({ key, clockId, name: kept[0].name, date, clocked: kept.map((p) => p.at.slice(11)), added: [], removed: [], notes, checked: false });
  }
  return sortDays(days);
}

const sortDays = (days: ClockDay[]) =>
  days.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, undefined, { numeric: true }));

/**
 * Put a new upload together with the days already being worked on. Files add up rather than replace each other:
 * yesterday's unfinished days stay, times people typed in are kept, and a punch-out after midnight that only shows
 * up in the next day's file completes the shift it belongs to.
 */
export function mergeUpload(old: ClockDay[], fresh: ClockDay[]): ClockDay[] {
  const before = new Map(old.map((d) => [d.key, d]));
  const inFile = new Set(fresh.map((d) => d.key));
  const merged = fresh.map((d) => {
    const o = before.get(d.key);
    if (!o) return d;
    const clocked = [...new Set([...o.clocked, ...d.clocked])].sort(byTime)
      .filter((t, i, all) => i === 0 || dayMinutes(t) - dayMinutes(all[i - 1]) >= DOUBLE_TAP_MINUTES);
    // A typed-in time the clock has since recorded itself isn't needed any more.
    const nearClocked = (t: string) => clocked.some((c) => Math.abs(dayMinutes(c) - dayMinutes(t)) < DOUBLE_TAP_MINUTES);
    return {
      ...d,
      clocked,
      added: o.added.filter((t) => !nearClocked(t)),
      removed: o.removed.filter((t) => clocked.includes(t)),
      notes: [...new Set([...o.notes, ...d.notes])],
      checked: o.checked && o.clocked.join() === clocked.join(),
    };
  });
  return sortDays([...merged, ...old.filter((d) => !inFile.has(d.key)).map((d) => ({ ...d, earlier: true }))]);
}
