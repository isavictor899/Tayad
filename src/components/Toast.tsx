import { useRef, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react';
import { haptic } from '../lib/haptic';
import { Icon } from './ui';

interface Toast {
  id: number;
  text: string;
  bad?: boolean;
  undo?: () => unknown;
}
let items: Toast[] = [];
let n = 0;
const subs = new Set<() => void>();
const emit = (next: Toast[]) => ((items = next), subs.forEach((f) => f()));
const dismiss = (id: number) => emit(items.filter((t) => t.id !== id));

/** A short message at the bottom. With `undo`, it stays longer and offers to take the action back. */
export function toast(text: string, opts: { undo?: () => unknown; bad?: boolean } = {}) {
  const t = { id: ++n, text, ...opts };
  emit([...items, t].slice(-2));
  if (!opts.bad) haptic.done();
  setTimeout(() => dismiss(t.id), opts.undo || opts.bad ? 7000 : 3200);
}
export const toastError = (e: unknown) => toast(e instanceof Error ? e.message : String(e), { bad: true });

/** Follows the finger left, right or down. Let go far enough, or flick, and it leaves; otherwise it settles back. */
function Swipeable({ className, onGone, children }: { className: string; onGone: () => void; children: ReactNode }) {
  const drag = useRef<{ pointer: number; x: number; y: number; axis?: 'x' | 'y'; trail: { by: number; at: number }[] } | null>(null);
  const swiped = useRef(false);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d?.pointer !== e.pointerId) return;
    if (!e.buttons) return release(e); // a mouse let go outside the message
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(dx, dy) < 8) return; // still a tap, so Undo keeps working
      d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      swiped.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const by = d.axis === 'x' ? dx : Math.max(0, dy);
    d.trail = [...d.trail.filter((p) => e.timeStamp - p.at < 100), { by, at: e.timeStamp }];
    e.currentTarget.style.transform = d.axis === 'x' ? `translateX(${by}px)` : `translateY(${by}px)`;
    e.currentTarget.style.opacity = String(Math.max(0.3, 1 - Math.abs(by) / 300));
  };

  const release = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d?.pointer !== e.pointerId) return;
    drag.current = null;
    if (!d.axis) return;
    const el = e.currentTarget;
    const by = d.axis === 'x' ? e.clientX - d.x : Math.max(0, e.clientY - d.y);
    const far = Math.abs(by);
    // Speed over the last moments only, so a slow drag can still end in a flick. A flick back cancels.
    const from = d.trail.find((p) => e.timeStamp - p.at < 100);
    const speed = from ? ((by - from.by) * Math.sign(by)) / Math.max(1, e.timeStamp - from.at) : 0; // px per ms
    const flicked = far > 24 && speed > 0.3;
    const leaves = e.type === 'pointerup' && (far > (d.axis === 'x' ? 90 : 48) || flicked);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { transform, opacity } = el.style;
    if (leaves) {
      if (still) return onGone();
      const to = d.axis === 'x' ? `translateX(${Math.sign(by) * innerWidth}px)` : `translateY(${by + 120}px)`;
      el.animate([{ transform, opacity }, { transform: to, opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' }).onfinish = onGone;
    } else {
      el.style.transform = el.style.opacity = '';
      if (!still) el.animate([{ transform, opacity }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
    }
  };

  return (
    <div
      className={className}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        swiped.current = false;
        drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, trail: [{ by: 0, at: e.timeStamp }] };
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onClickCapture={(e) => {
        // A swipe that starts on Undo must not press it.
        if (swiped.current && e.detail) e.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

export function ToastHost() {
  const list = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => items);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <Swipeable key={t.id} className={`toast ${t.bad ? 'bad' : ''}`} onGone={() => dismiss(t.id)}>
          <Icon name={t.bad ? 'warning' : 'done'} filled size={22} />
          <span>{t.text}</span>
          {t.undo && (
            <button
              onClick={async () => {
                dismiss(t.id);
                try {
                  await t.undo!();
                } catch (e) {
                  toastError(e);
                }
              }}
            >
              Undo
            </button>
          )}
        </Swipeable>
      ))}
    </div>
  );
}
