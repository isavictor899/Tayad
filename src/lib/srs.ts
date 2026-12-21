/**
 * Spaced repetition (a simplified SM-2, as used by Anki).
 * Grades: 0 = Again, 1 = Hard, 2 = Good, 3 = Easy.
 */
export type Grade = 0 | 1 | 2 | 3;

export interface SrsState {
  interval_days: number;
  ease: number;
  reps: number;
  lapses: number;
}

export interface SrsResult extends SrsState {
  due_at: string;
}

const DAY = 86_400_000;
const MAX_INTERVAL = 365;

export function schedule(card: SrsState, grade: Grade, now = new Date()): SrsResult {
  let { interval_days: interval, ease, reps, lapses } = card;
  if (grade === 0) {
    lapses += 1;
    reps = 0;
    ease = Math.max(1.3, ease - 0.2);
    // Seen again in the same session.
    return { interval_days: 0, ease, reps, lapses, due_at: new Date(now.getTime() + 10 * 60_000).toISOString() };
  }
  if (grade === 1) {
    interval = reps === 0 ? 1 : Math.max(1, interval * 1.2);
    ease = Math.max(1.3, ease - 0.15);
  } else if (grade === 2) {
    interval = reps === 0 ? 1 : reps === 1 ? 3 : interval * ease;
  } else {
    interval = reps === 0 ? 4 : Math.max(interval * ease * 1.3, interval + 1);
    ease += 0.15;
  }
  reps += 1;
  interval = Math.min(MAX_INTERVAL, Math.round(interval * 10) / 10);
  return { interval_days: interval, ease: Math.round(ease * 100) / 100, reps, lapses, due_at: new Date(now.getTime() + interval * DAY).toISOString() };
}

/** Labels for the grade buttons, e.g. "Good · 3d". */
export function previewIntervals(card: SrsState, now = new Date()): Record<Grade, string> {
  const fmt = (r: SrsResult) => {
    const mins = (new Date(r.due_at).getTime() - now.getTime()) / 60_000;
    if (mins < 60) return `${Math.round(mins)}m`;
    const d = mins / 1440;
    if (d < 30) return `${Math.round(d)}d`;
    return `${Math.round(d / 30)}mo`;
  };
  return {
    0: fmt(schedule(card, 0, now)),
    1: fmt(schedule(card, 1, now)),
    2: fmt(schedule(card, 2, now)),
    3: fmt(schedule(card, 3, now)),
  };
}
