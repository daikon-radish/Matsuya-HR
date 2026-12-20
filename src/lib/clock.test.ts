import { describe, expect, it } from 'vitest';
import { addPunch, buildDays, isClockExport, mergeUpload, nameKey, needsWork, parseMachineRows, parseStamp, removePunch, summarise, type ClockDay } from './clock';

const HEADER = ['Employee ID', 'Staff', 'Punch In Time', 'Punch Out Time', 'Work Time(Hours) - On system', 'Work Time(Hours) - calculated'];
const machine = (...rows: unknown[][]) => parseMachineRows([HEADER, ...rows]);
const days = (...rows: unknown[][]) => buildDays(machine(...rows));
const times = (d: ClockDay) => summarise(d).punches.map((p) => p.time + (p.added ? '*' : '')).join(' ');

describe('reading the time clock export', () => {
  it('recognises the time clock export', () => {
    expect(isClockExport(HEADER)).toBe(true);
    expect(isClockExport(['Employee', 'Date', 'Start'])).toBe(false);
  });

  it('reads Excel date-time numbers and text, and skips "--"', () => {
    expect(parseStamp(46330.37222222222)).toBe('2026-11-04 08:56');
    expect(parseStamp('2026-11-04 08:56')).toBe('2026-11-04 08:56');
    expect(parseStamp('04/11/2026 8:56:00 PM')).toBe('2026-11-04 20:56');
    expect(parseStamp('--')).toBeNull();
    const punches = machine([13995, 'Staff 4', '2026-11-04 18:17', '--', 'Error', 'ERROR']);
    expect(punches).toHaveLength(1);
  });

  it('ignores the machine pairing a missed punch with the next day', () => {
    // The machine paired 17:08 on the 3rd with 14:00 on the 4th (a 20.9 h "shift")
    const list = days([2, 'B', '2026-11-03 11:00', '2026-11-03 14:02'], [2, 'B', '2026-11-03 17:08', '2026-11-04 14:00'], [2, 'B', '2026-11-04 14:55', '2026-11-04 19:00']);
    expect(list.map((d) => [d.date, d.clocked.join(' ')])).toEqual([
      ['2026-11-03', '11:00 14:02 17:08'],
      ['2026-11-04', '14:00 14:55 19:00'],
    ]);
  });

  it('drops double taps but notes them', () => {
    const [d] = days([4, 'D', '2026-11-10 11:56', '2026-11-10 11:56'], [4, 'D', '2026-11-10 16:00', '']);
    expect(d.clocked).toEqual(['11:56', '16:00']);
    expect(d.notes[0]).toMatch(/Double tap/);
  });

  it('matches names regardless of word order, capitals, spacing and punctuation', () => {
    expect(nameKey('Tan Wei Ling')).toBe(nameKey('wei-ling  TAN'));
    expect(nameKey('Muhammad Hafiz')).not.toBe(nameKey('Muhammad Hafiz Bin Ali'));
  });
});

describe('working a day out from its punches', () => {
  it('a split shift: the gap between the two pairs is the unpaid break', () => {
    const s = summarise(days([10, 'A', '2026-11-04 08:56', '2026-11-04 13:24'], [10, 'A', '2026-11-04 14:03', '2026-11-04 15:10'])[0]);
    expect(s).toMatchObject({ start: '08:56', end: '15:10', breakMinutes: 39, issue: null, ready: true });
    expect(s.hours).toBeCloseTo(335 / 60, 5);
  });

  it('a late closing after midnight stays on the working day it started', () => {
    const [d] = days([3, 'C', '2026-11-07 17:00', '2026-11-08 00:40']);
    expect(d.date).toBe('2026-11-07');
    expect(summarise(d)).toMatchObject({ start: '17:00', end: '00:40', ready: true });
    expect(summarise(d).hours).toBeCloseTo(7.67, 2);
  });

  it('shows no hours while a punch is missing, and ticking the day does not get round it', () => {
    const [d] = days([2, 'B', '2026-11-04 14:00', '2026-11-04 14:55'], [2, 'B', '2026-11-04 19:00', '--']);
    expect(summarise({ ...d, checked: true })).toMatchObject({ start: null, end: null, breakMinutes: null, hours: null, missing: true, ready: false });
  });

  it('typing the missing time works out start, end and break, wherever it falls in the day', () => {
    const [d] = days([2, 'B', '2026-11-04 14:00', '2026-11-04 14:55'], [2, 'B', '2026-11-04 19:00', '--']);
    expect(summarise(addPunch(d, '11:00'))).toMatchObject({ start: '11:00', end: '19:00', breakMinutes: 55, ready: true });
    expect(summarise(addPunch(d, '22:00'))).toMatchObject({ start: '14:00', end: '22:00', breakMinutes: 245, ready: true });
    expect(summarise(addPunch(d, '00:30'))).toMatchObject({ start: '14:00', end: '00:30', ready: true });
    expect(times(addPunch(d, '11:00'))).toBe('11:00* 14:00 14:55 19:00');
  });

  it('a punch can be taken out and put back', () => {
    const [d] = days([2, 'B', '2026-11-04 11:00', '2026-11-04 11:20'], [2, 'B', '2026-11-04 19:00', '--']);
    const fixed = removePunch(d, '11:20');
    expect(summarise(fixed)).toMatchObject({ start: '11:00', end: '19:00', breakMinutes: 0, ready: true });
    expect(addPunch(fixed, '11:20')).toMatchObject({ added: [], removed: [] });
    expect(fixed.clocked).toHaveLength(3);
  });

  it('taking out every punch drops the day instead of asking for a time', () => {
    const [d] = days([2, 'B', '2026-11-04 11:00', '--']);
    const s = summarise(removePunch(d, '11:00'));
    expect([s.missing, s.ready, needsWork(s), needsWork(summarise(d))]).toEqual([false, false, false, true]);
  });

  it('a very long day needs a tick', () => {
    const [d] = days([5, 'E', '2026-11-06 08:00', '2026-11-06 22:00']);
    expect(summarise(d)).toMatchObject({ long: true, ready: false, hours: 14 });
    expect(summarise({ ...d, checked: true }).ready).toBe(true);
  });
});

describe('uploading day by day', () => {
  const monday = days([2, 'B', '2026-11-02 14:00', '2026-11-02 14:55'], [2, 'B', '2026-11-02 19:00', '--'], [6, 'F', '2026-11-02 17:00', '--']);

  it('keeps earlier days that are not finished, and lists days in date order', () => {
    const list = mergeUpload(monday, days([2, 'B', '2026-11-03 10:00', '2026-11-03 18:00'], [1, 'A', '2026-11-03 10:00', '2026-11-03 18:00']));
    expect(list.map((d) => `${d.date} ${d.name} ${d.earlier ? 'earlier' : 'latest'}`)).toEqual([
      '2026-11-02 B earlier', '2026-11-02 F earlier', '2026-11-03 A latest', '2026-11-03 B latest',
    ]);
  });

  it('a punch-out after midnight in the next file completes the shift before it', () => {
    expect(summarise(monday[1]).ready).toBe(false);
    const list = mergeUpload(monday, days([6, 'F', '2026-11-03 00:20', '2026-11-03 17:00'], [6, 'F', '2026-11-03 23:00', '--']));
    const f = list.filter((d) => d.name === 'F');
    expect(f.map(times)).toEqual(['17:00 00:20', '17:00 23:00']);
    expect(summarise(f[0])).toMatchObject({ start: '17:00', end: '00:20', ready: true });
  });

  it('the same or a newer file keeps the times typed in, unless the clock has since recorded them', () => {
    const edited = [addPunch(monday[0], '11:00'), addPunch(monday[1], '23:01')];
    const newer = days([2, 'B', '2026-11-02 14:00', '2026-11-02 14:55'], [2, 'B', '2026-11-02 19:00', '--'], [6, 'F', '2026-11-02 17:00', '2026-11-02 23:02']);
    expect(mergeUpload(edited, newer).map(times)).toEqual(['11:00* 14:00 14:55 19:00', '17:00 23:02']);
    expect(mergeUpload(edited, monday).map(times)).toEqual(['11:00* 14:00 14:55 19:00', '17:00 23:01*']);
  });

  it('a punch that was taken out stays out', () => {
    const three = days([2, 'B', '2026-11-02 11:00', '2026-11-02 11:20'], [2, 'B', '2026-11-02 19:00', '--']);
    const [d] = mergeUpload([removePunch(three[0], '11:20')], three);
    expect(times(d)).toBe('11:00 19:00');
  });
});
