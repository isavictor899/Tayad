import DOMPurify from 'dompurify';
import type { ReactNode } from 'react';
import type { ProgressStatus, Rotation, Topic } from '../lib/types';
import { ROTATIONS } from '../lib/types';

export function SafeHtml({ html, className = 'reader' }: { html: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
}

export function Snippet({ html }: { html: string }) {
  return <span dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html, { ALLOWED_TAGS: ['mark'] }) }} />;
}

export function Head({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="head">
      <div className="eyebrow">{eyebrow}</div>
      <h1 className="title">{title}</h1>
      {sub && <div className="muted">{sub}</div>}
      {children && <div className="row" style={{ marginTop: 14 }}>{children}</div>}
    </div>
  );
}

export function StatusDot({ status }: { status?: ProgressStatus }) {
  return <span className={`dot ${status ?? ''}`} title={status?.replace('_', ' ') ?? 'not started'} />;
}

export function Bar({ value }: { value: number }) {
  return (
    <div className="bar">
      <i style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </div>
  );
}

export function Loading({ text = 'Loading…' }: { text?: string }) {
  return <p className="muted">{text}</p>;
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return <div className="notice">⚠ {error instanceof Error ? error.message : String(error)}</div>;
}

export function TopicSelect({
  topics,
  value,
  onChange,
  rotation,
  allowNone = true,
}: {
  topics: Topic[];
  value: string | null;
  onChange: (id: string | null) => void;
  rotation?: Rotation | null;
  allowNone?: boolean;
}) {
  const rots = rotation ? ROTATIONS.filter((r) => r.id === rotation) : ROTATIONS;
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">Unfiled</option>}
      {rots.map((r) => (
        <optgroup key={r.id} label={r.name}>
          {topics
            .filter((t) => t.rotation === r.id)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.area} · {t.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

const paths: Record<string, string> = {
  today: 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  notes: 'M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h4',
  practice: 'M4 6h16v12H4zM8 10h8M8 14h5',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  import: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  plan: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  settings: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2-1-1-3-2 .4-1.5-1.5.4-2-3-1-1 2h-2l-1-2-3 1 .4 2L6 8l-2-.4-1 3 2 1v2l-2 1 1 3 2-.4L7.5 16l-.4 2 3 1 1-2h2l1 2 3-1-.4-2 1.5-1.5 2 .4 1-3-2-1z',
  sun: 'M12 7a5 5 0 100 10 5 5 0 000-10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
};
export function Icon({ name }: { name: keyof typeof paths | string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" width={20} height={20}>
      <path d={paths[name]} />
    </svg>
  );
}
