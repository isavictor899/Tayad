import type { Rotation, Topic } from './types';

export type Phase = 'learn' | 'revise' | 'mock';

export interface PlanWeek {
  index: number;
  start: Date;
  end: Date;
  phase: Phase;
  topicIds: string[];
}

export interface Plan {
  weeks: PlanWeek[];
  learnEnd: Date;
  reviseEnd: Date;
  exam: Date;
}

const DAY = 86_400_000;

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * Works back from the exam date:
 *  - learn:  first pass through every topic, rotation by rotation (~75%)
 *  - revise: second pass through every topic (~up to 60 days)
 *  - mock:   timed mocks and weak areas (last ~30 days)
 */
export function buildPlan(topics: Topic[], exam: Date, today: Date, order: Rotation[]): Plan {
  const start = startOfDay(today);
  const end = startOfDay(exam);
  const totalDays = Math.round((end.getTime() - start.getTime()) / DAY);
  if (totalDays <= 0) return { weeks: [], learnEnd: end, reviseEnd: end, exam: end };

  const mockDays = Math.min(30, Math.max(0, Math.floor(totalDays * 0.1)));
  const reviseDays = Math.min(60, Math.max(0, Math.floor(totalDays * 0.2)));
  const learnDays = totalDays - mockDays - reviseDays;
  const learnEnd = new Date(start.getTime() + learnDays * DAY);
  const reviseEnd = new Date(learnEnd.getTime() + reviseDays * DAY);

  const rank = (r: Rotation) => (order.indexOf(r) === -1 ? 99 : order.indexOf(r));
  const sorted = [...topics].sort((a, b) => rank(a.rotation) - rank(b.rotation) || a.position - b.position);

  const weeks: PlanWeek[] = [];
  const addPhase = (phase: Phase, from: Date, to: Date, ids: string[]) => {
    const days = Math.round((to.getTime() - from.getTime()) / DAY);
    if (days <= 0) return;
    const n = Math.ceil(days / 7);
    const buckets: string[][] = Array.from({ length: n }, () => []);
    ids.forEach((id, i) => buckets[Math.min(n - 1, Math.floor((i * n) / ids.length))].push(id));
    for (let w = 0; w < n; w++) {
      const ws = new Date(from.getTime() + w * 7 * DAY);
      const we = new Date(Math.min(to.getTime(), ws.getTime() + 7 * DAY) - DAY);
      weeks.push({ index: weeks.length, start: ws, end: we, phase, topicIds: buckets[w] });
    }
  };
  const ids = sorted.map((t) => t.id);
  addPhase('learn', start, learnEnd, ids);
  addPhase('revise', learnEnd, reviseEnd, ids);
  addPhase('mock', reviseEnd, end, []);
  return { weeks, learnEnd, reviseEnd, exam: end };
}

export function weekFor(plan: Plan, date: Date): PlanWeek | null {
  const d = startOfDay(date).getTime();
  return plan.weeks.find((w) => d >= w.start.getTime() && d <= w.end.getTime()) ?? null;
}

export function daysUntil(date: Date, today = new Date()): number {
  return Math.round((startOfDay(date).getTime() - startOfDay(today).getTime()) / DAY);
}
