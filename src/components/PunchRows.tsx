import { useState } from 'react';
import { dayMinutes, isEdited, type ClockDay, type DaySummary } from '../lib/clock';
import { t } from '../lib/i18n';
import Icon from './Icon';

type Punch = DaySummary['punches'][number];

interface Props {
  /** Whose day this is, for screen readers */
  label: string;
  day: ClockDay;
  summary: DaySummary;
  onAdd: (time: string) => void;
  onChange: (from: string, to: string) => void;
  onRemove: (time: string) => void;
  onUndo: () => void;
}

/**
 * A day's punches as table rows, one per in/out pair, under the day's own Start, End, Break and Hours columns.
 * With a punch missing, the last pair has a gap to type it into, and breaks and hours stay blank because
 * the pairs may be wrong until it's filled.
 */
export default function PunchRows({ label, day, summary: s, onAdd, onChange, onRemove, onUndo }: Props) {
  const [adding, setAdding] = useState(false);
  const pairs: [Punch, Punch | undefined][] = [];
  for (let i = 0; i < s.punches.length; i += 2) pairs.push([s.punches[i], s.punches[i + 1]]);

  const time = (p: Punch) => <Time key={p.time} punch={p} label={label} onChange={(to) => onChange(p.time, to)} onRemove={() => onRemove(p.time)} />;
  const actions = (
    <span className="punch-actions">
      {!s.missing && !adding && <button type="button" onClick={() => setAdding(true)}>{t('+ Add a punch')}</button>}
      {isEdited(day) && <button type="button" onClick={onUndo}>{t('Undo changes')}</button>}
    </span>
  );

  return (
    <>
      {pairs.map(([start, end], i) => {
        const before = i > 0 ? pairs[i - 1][1] : undefined;
        const last = i === pairs.length - 1 && !adding;
        return (
          <tr key={i} className={`pair-row${end ? '' : ' gap'}${last ? ' last' : ''}`}>
            <td colSpan={2} className="tip">{!end && <span className="hint">{t("Type the missing time, even if it's an earlier one")}</span>}</td>
            <td data-label={t('Start')}>{time(start)}</td>
            <td data-label={t('End')}>{end ? time(end) : <TimeBox key={s.punches.length} label={t('Missing time for {who}', { who: label })} onDone={(v) => v && onAdd(v)} />}</td>
            <td className="num wide-only">{!s.missing && before && t('{n} min', { n: dayMinutes(start.time) - dayMinutes(before.time) })}</td>
            <td className="num wide-only">{!s.missing && end && ((dayMinutes(end.time) - dayMinutes(start.time)) / 60).toFixed(2)}</td>
            <td className="acts">{last && actions}</td>
          </tr>
        );
      })}
      {(adding || !pairs.length) && (
        <tr className="pair-row last">
          <td colSpan={2} className="tip" />
          <td data-label={t('New punch')}>{adding && <TimeBox label={t('New punch for {who}', { who: label })} autoFocus onDone={(v) => { setAdding(false); if (v) onAdd(v); }} />}</td>
          <td colSpan={3} className="wide-only" />
          <td className="acts">{actions}</td>
        </tr>
      )}
    </>
  );
}

/** A punch: click it to change the time, × to take it out. */
function Time({ punch, label, onChange, onRemove }: { punch: Punch; label: string; onChange: (to: string) => void; onRemove: () => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <TimeBox label={t('Change {time} for {who}', { time: punch.time, who: label })} initial={punch.time} autoFocus onDone={(v) => { setEditing(false); if (v && v !== punch.time) onChange(v); }} />;
  return (
    <span className={`punch${punch.added ? ' added' : ''}`}>
      <button type="button" className="time" title={punch.added ? t('Typed in. Click to change') : t('From the time clock. Click to change')} aria-label={t('{time}, change for {who}', { time: punch.time, who: label })} onClick={() => setEditing(true)}>{punch.time}</button>
      <button type="button" className="remove" title={t('Take this punch out')} aria-label={t('Take out {time} for {who}', { time: punch.time, who: label })} onClick={onRemove}><Icon name="close" size={12} /></button>
    </span>
  );
}

/** Waits until you leave the box or press Enter, so the rows don't rearrange halfway through typing. */
function TimeBox({ label, initial = '', autoFocus, onDone }: { label: string; initial?: string; autoFocus?: boolean; onDone: (time: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      type="time"
      className="time-box"
      aria-label={label}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={() => onDone(value)}
    />
  );
}
