const PATHS = {
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  warn: 'M12 4L2.5 20h19L12 4zM12 10v4.5M12 17.2v.1',
  chevron: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  clip: 'M19 11.5l-7.5 7.5a4.5 4.5 0 01-6.4-6.4L13 4.7a3 3 0 014.3 4.2l-7.8 7.8a1.5 1.5 0 01-2.1-2.1L14.5 7.500',
  check: 'M5 12.5l4.5 4.5L19 7.500',
  clock: 'M12 7v5l3.5 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  play: 'M8 5.5v13l10.5-6.5L8 5.5z',
} as const;

/** Decorative: whatever it sits in carries the words (or an aria-label). */
export default function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
