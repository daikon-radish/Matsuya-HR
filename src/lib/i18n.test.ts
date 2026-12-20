import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDays, removePunch, summarise } from './clock';
import { ja } from './ja';

const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

/** The language is read when the app loads, so load it afresh with one saved. */
async function load(lang: string) {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: () => lang, setItem: () => {} });
  return { ...(await import('./i18n')), ...(await import('./dates')) };
}
afterEach(() => vi.unstubAllGlobals());

describe('Japanese', () => {
  it('keeps every filled-in value and all bold text', () => {
    for (const [en, text] of Object.entries(ja)) {
      expect([en, holes(text)]).toEqual([en, holes(en)]);
      expect([en, text.split('**').length]).toEqual([en, en.split('**').length]);
    }
  });

  it('covers the messages the clock logic produces', () => {
    const day = (...times: string[]) => buildDays(times.map((x) => ({ clockId: '1', name: 'A', at: `2026-11-04 ${x}` })))[0];
    const issues = [summarise(day('09:00')), summarise(removePunch(day('09:00'), '09:00')), summarise(day('06:00', '23:00'))].map((s) => s.issue!);
    for (const issue of issues) expect(ja).toHaveProperty([issue]);
    expect(day('09:00', '09:01').notes).toEqual(['Double tap at 09:01 ignored']);
  });

  it('shows Japanese text and dates when chosen, and English otherwise', async () => {
    const j = await load('ja');
    expect(j.t('Add {n} day(s) to timesheets', { n: 3 })).toBe('3件を勤怠表に追加');
    expect([j.formatDate('2026-11-04'), j.formatDay('2026-11-04'), j.formatDayShort('2026-11-04'), j.formatMonth(2026, 11)]).toEqual(['2026年11月4日', '2026年11月4日（水）', '11月4日（水）', '2026年11月']);
    expect(j.tText('Company picnic')).toBe('Company picnic');
    const e = await load('en');
    expect(e.t('Add {n} day(s) to timesheets', { n: 3 })).toBe('Add 3 days to timesheets');
    expect(e.t('Add {n} day(s) to timesheets', { n: 1 })).toBe('Add 1 day to timesheets');
    expect(e.t('Mark {n} past shift(s) as worked, using the scheduled hours?', { n: 12 })).toBe('Mark 12 past shifts as worked, using the scheduled hours?');
    expect([e.formatDate('2026-11-04'), e.formatDay('2026-11-04'), e.formatDayShort('2026-11-04'), e.formatMonth(2026, 11)]).toEqual(['4 Nov 2026', 'Wed 4 Nov 2026', 'Wed 4 Nov', 'November 2026']);
  });

  it('translates saved English that has values filled in', async () => {
    const keys = ['Overtime of {hours} exceeds the MOM limit of 72 hours a month.'] as const;
    const j = await load('ja');
    expect(j.tFilled('Overtime of 80 h exceeds the MOM limit of 72 hours a month.', [...keys])).toBe('残業時間（80 h）が、MOMの上限である月72時間を超えています。');
    expect(j.tFilled('Net pay is negative. Check the deductions.', [...keys])).toBe('差引支給額がマイナスです。控除を確認してください。');
    expect(j.tFilled('Something new', [...keys])).toBe('Something new');
  });

  it('keeps shared documents in English, then goes back', async () => {
    const j = await load('ja');
    expect(j.inEnglish(() => j.formatDate('2026-11-04'))).toBe('4 Nov 2026');
    expect(j.formatDate('2026-11-04')).toBe('2026年11月4日');
  });
});
