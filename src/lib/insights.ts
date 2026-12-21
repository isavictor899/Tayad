// Where your reading time goes: which rotations get too much, which get left behind.
import { ROTATIONS, rotationOf } from './units';

export const MAIN = ['imed', 'surg', 'paeds', 'rh'] as const;

export interface Balance {
  perRotation: { id: string; name: string; seconds: number; share: number; lastRead: string | null }[];
  total: number;
  notes: { kind: 'too_much' | 'neglected' | 'never' | 'good'; rotation?: string; text: string }[];
}

export function balance(log: { day: string; unit: string | null; seconds: number }[], today = new Date(), days = 14): Balance {
  const since = new Date(today.getTime() - days * 86400e3).toISOString().slice(0, 10);
  const recent = log.filter((l) => l.day >= since);
  const total = recent.reduce((s, l) => s + l.seconds, 0);
  const perRotation = ROTATIONS.map((r) => {
    const mine = log.filter((l) => rotationOf(l.unit)?.id === r.id);
    const seconds = recent.filter((l) => rotationOf(l.unit)?.id === r.id).reduce((s, l) => s + l.seconds, 0);
    const lastRead = mine.filter((l) => l.seconds > 0).map((l) => l.day).sort().pop() ?? null;
    return { id: r.id, name: r.name, seconds, share: total ? seconds / total : 0, lastRead };
  });
  const notes: Balance['notes'] = [];
  const hours = (s: number) => (s / 3600).toFixed(s < 36000 ? 1 : 0);
  const daysSince = (d: string | null) => (d ? Math.floor((today.getTime() - new Date(d + 'T12:00:00').getTime()) / 86400e3) : null);

  if (total >= 2 * 3600) {
    for (const r of perRotation.filter((x) => (MAIN as readonly string[]).includes(x.id))) {
      if (r.share > 0.45) notes.push({ kind: 'too_much', rotation: r.id, text: `${r.name} took ${Math.round(r.share * 100)}% of your reading in the last ${days} days (${hours(r.seconds)} h).` });
    }
  }
  for (const r of perRotation.filter((x) => (MAIN as readonly string[]).includes(x.id))) {
    const since = daysSince(r.lastRead);
    if (since === null) {
      if (total > 0) notes.push({ kind: 'never', rotation: r.id, text: `No ${r.name} reading in Tayad yet.` });
    } else if (since >= 7) notes.push({ kind: 'neglected', rotation: r.id, text: `${r.name}: nothing read for ${since} days.` });
    else if (total >= 3 * 3600 && r.share < 0.1) notes.push({ kind: 'neglected', rotation: r.id, text: `${r.name} only got ${Math.round(r.share * 100)}% of your time lately.` });
  }
  if (total >= 2 * 3600 && !notes.length) notes.push({ kind: 'good', text: 'Your time is spread well across IMed, Surgery, Paeds and RH.' });
  return { perRotation, total, notes };
}
