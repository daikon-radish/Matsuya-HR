// Autosave for the Daily clock-ins page, so the page can be closed while a missing time is checked with staff.
// Kept in this browser, per login: it holds staff hours, and the settings table is readable by every employee.
import type { ClockDay } from './clock';

export interface ClockDraft {
  version: 1;
  savedAt: string;
  /** Name of the last file uploaded */
  file: string;
  days: ClockDay[];
}

const key = (userId: string) => `clock-draft:${userId}`;

export function loadDraft(userId: string): ClockDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(key(userId)) ?? 'null') as ClockDraft | null;
    return d?.version === 1 && Array.isArray(d.days) && d.days.length ? d : null;
  } catch {
    return null;
  }
}

/** Returns when it was saved, or null if this browser won't store it (private window, storage full). */
export function saveDraft(userId: string, file: string, days: ClockDay[]): string | null {
  const savedAt = new Date().toISOString();
  try {
    localStorage.setItem(key(userId), JSON.stringify({ version: 1, savedAt, file, days } satisfies ClockDraft));
    return savedAt;
  } catch {
    return null;
  }
}

export function clearDraft(userId: string): void {
  try {
    localStorage.removeItem(key(userId));
  } catch {
    // Nothing stored, nothing to clear
  }
}
