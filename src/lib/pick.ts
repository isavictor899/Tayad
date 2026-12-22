// Small choices Tayad makes for you: what to open next, and what the front of Home shows.
import type { LibraryState } from '../library';
import type { Balance } from './insights';
import type { LibFile, Progress } from './library';
import { rotationOf } from './units';

type Lib = Pick<LibraryState, 'files' | 'byId' | 'progress' | 'readNext' | 'here'>;
const OPENS_INSIDE = ['pdf', 'docx', 'pptx', 'txt', 'md', 'png', 'jpg', 'jpeg', 'webp'];
const byTitle = (a: LibFile, b: LibFile) => a.title.localeCompare(b.title, undefined, { numeric: true });

export function whereText(f: LibFile, p: Progress | undefined): string {
  if (!p) return '';
  if (p.status === 'done') return 'Finished';
  if (!p.total) return 'Opened';
  if (f.ext === 'docx') return `${p.position}% read`;
  return `${f.ext === 'pptx' ? 'Slide' : 'Page'} ${p.position} of ${p.total}`;
}
export const share = (p: Progress | undefined) => (!p ? 0 : p.status === 'done' ? 1 : p.total ? p.position / p.total : 0);

/** Files you're in the middle of, latest first. */
export const reading = (lib: Lib): LibFile[] =>
  [...lib.progress.values()]
    .filter((p) => p.status !== 'done' && lib.byId.has(p.file_id) && lib.byId.get(p.file_id)!.section !== 'skip')
    .sort((a, b) => b.last_opened_at.localeCompare(a.last_opened_at))
    .map((p) => lib.byId.get(p.file_id)!);

export const queued = (lib: Lib): LibFile[] =>
  lib.readNext.map((id) => lib.byId.get(id)).filter((f): f is LibFile => !!f && f.section !== 'skip' && lib.progress.get(f.id)?.status !== 'done');

/** After this file: your own Read next list, otherwise the next unfinished file in the same unit. */
export function nextUp(lib: Lib, f: LibFile): LibFile | undefined {
  const mine = queued(lib).find((x) => x.id !== f.id);
  if (mine) return mine;
  const unit = lib.files.filter((x) => x.section === f.section && x.unit === f.unit && x.kind !== 'textbook').sort(byTitle);
  const at = unit.findIndex((x) => x.id === f.id);
  return [...unit.slice(at + 1), ...unit.slice(0, Math.max(0, at))].find((x) => x.id !== f.id && lib.progress.get(x.id)?.status !== 'done' && lib.here(x));
}

export interface HeroPick {
  file: LibFile;
  title: string;
  line: string;
  action: string;
}

/** The front of Home: where you stopped, what you lined up, and the rotation you've been leaving behind. */
export function heroPicks(lib: Lib, bal: Balance | null, today = new Date()): HeroPick[] {
  const out: HeroPick[] = [];
  const add = (p: HeroPick) => !out.some((x) => x.file.id === p.file.id) && out.push(p);
  const last = reading(lib)[0];
  if (last) add({ file: last, title: last.title, line: whereText(last, lib.progress.get(last.id)), action: 'Continue' });
  const q = queued(lib)[0];
  if (q) add({ file: q, title: q.title, line: 'First on your Read next list', action: lib.progress.has(q.id) ? 'Continue' : 'Start reading' });
  for (const n of bal?.notes ?? []) {
    if (out.length >= 4 || !n.rotation || n.kind === 'too_much' || n.kind === 'good') continue;
    const r = bal!.perRotation.find((x) => x.id === n.rotation)!;
    const file = lib.files
      .filter((f) => f.section === 'notes' && rotationOf(f.unit)?.id === n.rotation && f.kind !== 'textbook' && OPENS_INSIDE.includes(f.ext) && !lib.progress.has(f.id) && lib.here(f))
      .sort((a, b) => (a.unit ?? '').localeCompare(b.unit ?? '') || byTitle(a, b))[0];
    if (!file) continue;
    const days = r.lastRead ? Math.floor((today.getTime() - new Date(r.lastRead + 'T12:00:00').getTime()) / 86400e3) : null;
    const title = days === null ? `You haven't started ${r.name}` : days >= 7 ? `${days} days since you read ${r.name}` : `${r.name} is falling behind`;
    add({ file, title, line: `Try ${file.title}`, action: 'Start reading' });
  }
  return out;
}

/** Files that turned up after your first big import, newest first. */
export function justAdded(files: LibFile[], now = Date.now()): LibFile[] {
  const mine = files.filter((f) => f.section !== 'skip');
  if (!mine.length) return [];
  const first = Math.min(...mine.map((f) => Date.parse(f.created_at)));
  return mine
    .filter((f) => Date.parse(f.created_at) > first + 86400e3 && Date.parse(f.created_at) > now - 14 * 86400e3)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 15);
}
