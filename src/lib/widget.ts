// What the Android home screen widget shows. The app works it out and hands it over;
// WidgetPick.java then chooses the right class for the time of day, with Tayad closed.
import type { LibraryState } from '../library';
import { TayadFiles } from './files/android';
import { MAIN } from './insights';
import { isApp } from './native';
import type { ClassRow } from './notify';
import { reading, share, whereText } from './pick';
import { classesOn, isoDay } from './timetable';
import { ROTATIONS, rotationOf } from './units';

/** How far ahead the widget knows your classes if Tayad isn't opened. */
const DAYS_AHEAD = 56;

/** Every class in the coming weeks on its real date, so the phone needn't know about weekly slots and dated lectures. */
export function widgetClasses(classes: ClassRow[], from = new Date()) {
  const day = (i: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
  return {
    any: classes.length > 0,
    until: isoDay(day(DAYS_AHEAD - 1)),
    list: Array.from({ length: DAYS_AHEAD }, (_, i) => day(i)).flatMap((d) =>
      classesOn(classes, d).map((c) => ({
        day: isoDay(d),
        starts: c.starts,
        ends: c.ends ?? '',
        title: c.title,
        sub: [c.course, c.venue, c.lecturer].filter(Boolean).join(', '),
      })),
    ),
  };
}

type Lib = Pick<LibraryState, 'files' | 'byId' | 'progress' | 'readNext' | 'here'>;

/** The file you had open last, and when you last opened something in each main rotation you have notes for. */
export function widgetReading(lib: Lib) {
  const f = reading(lib)[0];
  const p = f && lib.progress.get(f.id);
  const last = new Map<string, string>();
  for (const x of lib.progress.values()) {
    const r = rotationOf(lib.byId.get(x.file_id)?.unit)?.id;
    if (r && x.last_opened_at > (last.get(r) ?? '')) last.set(r, x.last_opened_at);
  }
  const have = new Set(lib.files.filter((x) => x.section === 'notes').map((x) => rotationOf(x.unit)?.id));
  return {
    file: f ? { id: f.id, title: f.title, where: whereText(f, p), percent: Math.round(share(p) * 100), rot: rotationOf(f.unit)?.id ?? 'none' } : null,
    // Nothing to nudge about until you've started reading in Tayad.
    rotations: last.size
      ? ROTATIONS.filter((r) => (MAIN as readonly string[]).includes(r.id) && have.has(r.id)).map((r) => ({
          id: r.id,
          name: r.short ?? r.name,
          last: last.has(r.id) ? isoDay(new Date(last.get(r.id)!)) : '',
        }))
      : [],
  };
}

const sent = new Map<string, string>();
function send(part: 'classes' | 'reading', value: unknown) {
  if (!isApp) return;
  const json = JSON.stringify(value);
  if (sent.get(part) === json) return;
  sent.set(part, json);
  TayadFiles.widgetSet({ part, value: json }).catch(() => sent.delete(part));
}
export const sendWidgetClasses = (classes: ClassRow[]) => send('classes', widgetClasses(classes));
export const sendWidgetReading = (lib: Lib) => send('reading', widgetReading(lib));

/** Signed out: the phone clears the widget itself, so the next sign-in must send everything again. */
export const forgetWidget = () => sent.clear();

const OPEN = 'ke.tayad.app://open';
/** The screen a tap on the widget asks for, or null if the address isn't the widget's. */
export function widgetRoute(url: string | null | undefined): string | null {
  if (!url?.startsWith(OPEN + '/')) return null;
  const route = url.slice(OPEN.length);
  return /^\/(schedule|notes|folders|read\/[\w-]+|unit\/[\w.]+)?$/.test(route) ? route : null;
}
