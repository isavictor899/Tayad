import { useSyncExternalStore } from 'react';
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

export function ToastHost() {
  const list = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => items);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>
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
        </div>
      ))}
    </div>
  );
}
