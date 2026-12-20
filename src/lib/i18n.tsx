// English and Japanese. The English text is the key, so pages stay readable: t('Save shift').
// Only texts listed in ja.ts are accepted, so a missing translation fails the build.
// Documents that get shared (payslips, Excel files) stay in English.
import type { ReactNode } from 'react';
import { ja } from './ja';

export type Lang = 'en' | 'ja';
export type Key = keyof typeof ja;
type Vars<S extends string> = S extends `${string}{${infer V}}${infer Rest}` ? V | Vars<Rest> : never;

const STORE = 'lang';

function saved(): Lang {
  try {
    return localStorage.getItem(STORE) === 'ja' ? 'ja' : 'en';
  } catch {
    return 'en';
  }
}

let lang: Lang = saved();
export const getLang = () => lang;

/** Remembered by this browser. Reloading is the simple way to redraw everything, calendars included. */
export function setLang(next: Lang) {
  localStorage.setItem(STORE, next);
  window.location.reload();
}

/** '1 day(s)' → '1 day', '3 day(s)' → '3 days' */
const plural = (text: string) => text.replace(/\b(\d+)((?: \w+)*? \w+)\(s\)/g, (_, n, words) => `${n}${words}${n === '1' ? '' : 's'}`);

/** t('Copy {n} shift(s)', { n: 3 }) */
export function t<K extends Key>(key: K, ...args: [Vars<K>] extends [never] ? [] : [Record<Vars<K>, string | number>]): string {
  const vars = args[0] as Record<string, string | number> | undefined;
  const text: string = lang === 'ja' ? ja[key] : key;
  return vars ? plural(text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name]))) : text;
}

/** For text that comes from the database or the server: translated if we know it, otherwise shown as it is. */
export function tText(text: string): string {
  return (lang === 'ja' && (ja as Record<string, string>)[text]) || text;
}

/** The same for saved English that has values filled in, e.g. 'Double tap at 08:56 ignored'. */
export function tFilled(text: string, keys: Key[]): string {
  if (lang === 'en') return plural(text);
  for (const key of keys) {
    const names = [...key.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const parts = key.split(/\{\w+\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const found = text.match(new RegExp(`^${parts.join('(.+?)')}$`));
    if (found) return ja[key].replace(/\{(\w+)\}/g, (_, name) => found[names.indexOf(name) + 1]);
  }
  return tText(text);
}

/** Run something in English whatever the language, for documents that get shared. */
export function inEnglish<T>(fn: () => T): T {
  const before = lang;
  lang = 'en';
  try {
    return fn();
  } finally {
    lang = before;
  }
}

/** '**word**' → bold, so a sentence can be translated in one piece. */
export function bold(text: string): ReactNode {
  return text.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}
