import type { ReactNode } from 'react';
import { ROTATIONS, unitLabel, type Section } from '../lib/units';

export function Head({ eyebrow, title, sub, right }: { eyebrow?: string; title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="title">{title}</h1>
        {sub && <p className="muted" style={{ margin: 0 }}>{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export const Loading = ({ text = 'Loading…' }: { text?: string }) => <p className="muted">{text}</p>;

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : typeof error === 'string' ? error : 'Something went wrong';
  return <div className="notice error">{msg}</div>;
}

export function Bar({ value, max = 1 }: { value: number; max?: number }) {
  return (
    <div className="bar">
      <span style={{ width: `${Math.max(0, Math.min(100, (value / Math.max(max, 1e-9)) * 100))}%` }} />
    </div>
  );
}

export const SECTIONS: { id: Section; name: string }[] = [
  { id: 'notes', name: 'Notes' },
  { id: 'clinicals', name: 'Clinicals' },
  { id: 'past_papers', name: 'Past papers' },
  { id: 'skip', name: 'Not notes (hidden)' },
];

/** Every rotation and unit, for moving a file or choosing what to read. */
export function UnitSelect({ value, onChange, allowNone }: { value: string | null; onChange: (v: string | null) => void; allowNone?: boolean }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone ? <option value="">No rotation</option> : !value && <option value="">Choose a unit…</option>}
      {ROTATIONS.map((r) => (
        <optgroup key={r.id} label={r.name}>
          <option value={r.id}>{r.name}{r.units.length ? ' (general)' : ''}</option>
          {r.units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export const UnitLabel = ({ id }: { id: string | null }) => <>{unitLabel(id)}</>;

const paths: Record<string, string> = {
  home: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  notes: 'M4 5a2 2 0 012-2h5v18H6a2 2 0 01-2-2zM13 3h5a2 2 0 012 2v14a2 2 0 01-2 2h-5z',
  clinicals: 'M9 3v5a3 3 0 006 0V3M12 11v4a4 4 0 008 0v-2M20 13a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  papers: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3',
  schedule: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M9 14h2v2H9z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  folder: 'M3 6h6l2 2h10v11H3z',
  settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2-1-1-3-2 .4-1.5-1.5.4-2-3-1-1 2h-2l-1-2-3 1 .4 2L6 8l-2-.4-1 3 2 1v2l-2 1 1 3 2-.4L7.5 16l-.4 2 3 1 1-2h2l1 2 3-1-.4-2 1.5-1.5 2 .4 1-3-2-1z',
  sun: 'M12 7a5 5 0 100 10 5 5 0 000-10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  play: 'M8 5v14l11-7z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12l5 5L20 7',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  phone: 'M8 2h8a2 2 0 012 2v16a2 2 0 01-2 2H8a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2',
  laptop: 'M5 5h14v10H5zM2 19h20',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4',
  move: 'M4 7h10M4 12h16M4 17h8M17 4l3 3-3 3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  night: 'M12 3a9 9 0 109 9 7 7 0 01-9-9z',
  sort: 'M4 6h16M7 12h10M10 18h4',
  chevron: 'M9 5l7 7-7 7',
  book: 'M5 4h9a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h9M9 8h5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
};
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden>
      <path d={paths[name] ?? ''} />
    </svg>
  );
}
