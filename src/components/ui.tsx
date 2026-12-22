import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Link, useNavigate, type LinkProps } from 'react-router-dom';
import { haptic } from '../lib/haptic';
import { useBackCloses } from '../lib/back';
import { ICONS, type IconName } from './icons';
import { ROTATIONS, unitLabel, type Section } from '../lib/units';

export function Head({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="head">
      <div>
        <h1 className="title">{title}</h1>
        {sub && <p className="head-sub">{sub}</p>}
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

export function Bar({ value, max = 1, rot }: { value: number; max?: number; rot?: string }) {
  return (
    <div className={`bar ${rot ? `rot-${rot}` : ''}`}>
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

export function Icon({ name, size = 22, filled }: { name: IconName; size?: number; filled?: boolean }) {
  return (
    <svg viewBox="0 0 256 256" fill="currentColor" width={size} height={size} aria-hidden>
      <path d={ICONS[name][filled ? 1 : 0]} />
    </svg>
  );
}

/** A panel from the bottom (centred on a laptop). Back, Escape or a tap outside closes it. */
export function Sheet({ onClose, title, children }: { onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useBackCloses(onClose);
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {title && (
          <div className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** A link that lets the picture you tapped grow into the next screen's header (where the phone supports it). */
export function Go({ to, onClick, children, ...rest }: LinkProps) {
  const nav = useNavigate();
  return (
    <Link
      to={to}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        haptic.tap();
        const start = document.startViewTransition?.bind(document);
        if (!start || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        e.preventDefault();
        const art = e.currentTarget.querySelector<HTMLElement>('[data-art]');
        if (art) art.style.viewTransitionName = 'art';
        start(() => {
          if (art) art.style.viewTransitionName = '';
          flushSync(() => nav(to));
        });
      }}
    >
      {children}
    </Link>
  );
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
