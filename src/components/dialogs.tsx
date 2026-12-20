// Questions and short confirmations, shown the same way everywhere: await ask(…), toast(…).
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { errorMessage } from '../lib/data';
import { t } from '../lib/i18n';
import Icon from './Icon';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled])';
/** Open dialogs, the top one last: only that one answers the keyboard. */
const stack: HTMLElement[] = [];

/** Keeps the keyboard inside a dialog, closes it with Esc, and gives focus back afterwards. */
export function useDialog(onClose: () => void): RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    stack.push(el);
    (el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus();
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== el) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent);
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (!el.contains(document.activeElement) || document.activeElement === edge || (e.shiftKey && document.activeElement === el)) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(el), 1);
      if (before?.isConnected) before.focus();
    };
  }, []);
  return ref;
}

// ---- Questions ----

interface Question {
  text: string;
  /** What the button does, as a verb: "Delete shift", not "OK" */
  ok: string;
  danger?: boolean;
  /** Ask for some text as well */
  input?: string;
  answer: (value: string | null) => void;
}
let showQuestion: (q: Question) => void = () => {};

/** Asks before something that matters. Resolves to true if they go ahead. */
export const ask = (text: string, ok: string, opts: { danger?: boolean } = {}) =>
  new Promise<boolean>((resolve) => showQuestion({ text, ok, ...opts, answer: (v) => resolve(v !== null) }));

/** The same with a box to type in. Resolves to null if they change their mind. */
export const askText = (text: string, input: string, ok: string) => new Promise<string | null>((answer) => showQuestion({ text, input, ok, answer }));

function QuestionBox({ q, onDone }: { q: Question; onDone: () => void }) {
  const [value, setValue] = useState('');
  const finish = (v: string | null) => {
    onDone();
    q.answer(v);
  };
  const ref = useDialog(() => finish(null));
  const [first, ...rest] = q.text.split('\n').filter(Boolean);
  return (
    <div className="modal-backdrop ask-backdrop" onMouseDown={(e) => e.target === e.currentTarget && finish(null)}>
      <div ref={ref} className="modal ask" role="alertdialog" aria-modal="true" aria-label={first} tabIndex={-1}>
        <form onSubmit={(e) => { e.preventDefault(); finish(value); }}>
          <div className="modal-body">
            <p className="ask-text">{first}</p>
            {rest.map((x) => <p key={x}>{x}</p>)}
            {q.input != null && (
              <label className="field">{q.input}<input data-autofocus value={value} onChange={(e) => setValue(e.target.value)} /></label>
            )}
          </div>
          <div className="modal-foot">
            {/* Pressing Enter by habit shouldn't delete anything, so "go back" has the focus there. */}
            <button type="button" className="btn" data-autofocus={q.danger || undefined} onClick={() => finish(null)}>{t('Go back')}</button>
            <button type="submit" className={`btn ${q.danger ? 'btn-destroy' : 'btn-primary'}`} data-autofocus={(!q.danger && q.input == null) || undefined}>{q.ok}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---- Toasts ----

interface Toast {
  id: number;
  text: string;
  bad?: boolean;
  undo?: () => Promise<unknown>;
}
let showToast: (x: Toast) => void = () => {};
let nextId = 1;

/** "Shift saved". With `undo`, offers to take it back. */
export const toast = (text: string, undo?: () => Promise<unknown>) => showToast({ id: nextId++, text, undo });

/** Something failed where there's no better place to say so. Stays until closed. */
export const toastError = (err: unknown) => showToast({ id: nextId++, text: errorMessage(err), bad: true });

/** Put once at the top of the app. */
export function DialogHost() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const drop = useCallback((id: number) => setToasts((l) => l.filter((x) => x.id !== id)), []);
  showQuestion = (q) => setQuestions((l) => [...l, q]);
  showToast = (x) => setToasts((l) => [...l.slice(-2), x]);
  return (
    <>
      {questions.slice(0, 1).map((q) => <QuestionBox key={q.text} q={q} onDone={() => setQuestions((l) => l.slice(1))} />)}
      <div className="toasts no-print" role="status" aria-live="polite">
        {toasts.map((x) => <ToastBox key={x.id} x={x} onDone={() => drop(x.id)} />)}
      </div>
    </>
  );
}

function ToastBox({ x, onDone }: { x: Toast; onDone: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || x.bad) return;
    const timer = setTimeout(onDone, x.undo ? 9000 : 5000);
    return () => clearTimeout(timer);
  }, [held, x, onDone]);
  async function undo() {
    onDone();
    try {
      await x.undo!();
    } catch (err) {
      toastError(err);
    }
  }
  return (
    <div className={`toast${x.bad ? ' bad' : ''}`} onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <Icon name={x.bad ? 'warn' : 'check'} />
      <span>{x.text}</span>
      {x.undo && <button type="button" className="toast-undo" onClick={undo}>{t('Undo')}</button>}
      <button type="button" className="toast-close" aria-label={t('Close')} onClick={onDone}><Icon name="close" size={14} /></button>
    </div>
  );
}

// ---- Unsaved changes ----

const leaveQuestion = () => ask(`${t('Leave without saving?')}\n${t("The changes you've made here will be lost.")}`, t('Leave without saving'), { danger: true });

/** While a page has changes that aren't saved, asks before a link or closing the tab throws them away. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = async (e: MouseEvent) => {
      const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]');
      if (!link || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (await leaveQuestion()) window.location.hash = link.getAttribute('href')!;
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);
}

export const discardQuestion = () => ask(`${t('Close without saving?')}\n${t("The changes you've made here will be lost.")}`, t('Close without saving'), { danger: true });
