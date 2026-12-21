import { describe, expect, it } from 'vitest';
import { forPage, forRole, LABEL, search, SECTIONS, TOPICS } from './help';
import { ja } from './ja';

describe('help guide', () => {
  it('every [[label]] is a real label in the app, so it shows in both languages', () => {
    const missing: string[] = [];
    for (const x of TOPICS)
      for (const text of [x.intro.en, x.intro.ja, ...x.steps.en, ...x.steps.ja, ...(x.tips?.en ?? []), ...(x.tips?.ja ?? [])])
        for (const [, label] of text.matchAll(LABEL)) if (!(label in ja)) missing.push(`${x.id}: ${label}`);
    expect(missing).toEqual([]);
  });

  it('English and Japanese have the same steps, tips and labels', () => {
    for (const x of TOPICS) {
      expect(x.steps.ja.length, x.id).toBe(x.steps.en.length);
      expect(x.tips?.ja.length, x.id).toBe(x.tips?.en.length);
      const labels = (lines: string[]) => lines.flatMap((s) => [...s.matchAll(LABEL)].map((m) => m[1])).sort();
      expect(labels(x.steps.ja), x.id).toEqual(labels(x.steps.en));
    }
  });

  it('every video and its still are there in both languages', () => {
    const files = new Set(Object.keys(import.meta.glob('../../public/help/*.{mp4,jpg}')).map((f) => f.split('/').pop()!));
    expect(files.size).toBeGreaterThan(0);
    const missing = TOPICS.filter((x) => x.video).flatMap((x) => ['en', 'ja'].flatMap((l) => [`${x.id}.${l}.mp4`, `${x.id}.${l}.jpg`])).filter((f) => !files.has(f));
    expect(missing).toEqual([]);
  });

  it('ids are unique and every topic is in a section', () => {
    expect(new Set(TOPICS.map((x) => x.id)).size).toBe(TOPICS.length);
    for (const x of TOPICS) expect(SECTIONS.some((s) => s.id === x.section)).toBe(true);
  });

  it('shows each person only their own guides; HR sees all', () => {
    expect(forRole('hr')).toHaveLength(TOPICS.length);
    expect(forRole('employee').map((x) => x.id)).toEqual(['sign-in', 'language', 'my-shifts', 'my-availability', 'my-leave', 'my-payslips']);
    expect(forRole('manager').some((x) => x.id === 'clock-ins')).toBe(true);
    expect(forRole('manager').some((x) => x.id === 'payroll-run')).toBe(false);
  });

  it('finds topics by everyday words, in either language', () => {
    const ids = (q: string) => search(TOPICS, q).map((x) => x.id);
    expect(ids('mc')).toContain('my-leave');
    expect(ids('MC').slice(0, 3)).toContain('leave-record');
    expect(ids('overtime')[0]).toBe('payslip-adjust');
    expect(ids('missing punch')[0]).toBe('missing-punch');
    expect(ids('打刻漏れ')[0]).toBe('missing-punch');
    expect(ids('給与明細')).toContain('my-payslips');
    expect(ids('forgot password')).toContain('create-login');
    expect(ids('シフトを保存')).toContain('roster-add'); // a Japanese button label
    expect(ids('zzz')).toEqual([]);
  });

  it('suggests the guides for the page someone came from', () => {
    expect(forPage(TOPICS, '/hr/roster').map((x) => x.id)).toEqual(['roster-add', 'roster-copy']);
    expect(forPage(TOPICS, '/hr/employees/123').map((x) => x.id)).toContain('leave-balance');
    expect(forPage(TOPICS, '/hr').map((x) => x.id)).toEqual(['dashboard']);
  });
});
