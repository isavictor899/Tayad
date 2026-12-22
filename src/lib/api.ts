import { supabase } from './supabase';
import type { ClassRow, Reminder } from './notify';
import type { Timetable } from './timetable';

export interface Settings {
  exam_date: string | null;
  class_digest_time: string;
  notify_classes: boolean;
}
export const DEFAULT_SETTINGS: Settings = { exam_date: null, class_digest_time: '20:00', notify_classes: true };

const check = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export async function getSettings(): Promise<Settings> {
  const row = check(await supabase.from('tayad_settings').select('exam_date, class_digest_time, notify_classes').maybeSingle());
  return { ...DEFAULT_SETTINGS, ...(row ?? {}) };
}
export async function saveSettings(s: Partial<Settings>) {
  const { data } = await supabase.auth.getSession();
  check(await supabase.from('tayad_settings').upsert({ user_id: data.session!.user.id, ...s, updated_at: new Date().toISOString() }));
}

export const getReminders = async () => check(await supabase.from('tayad_reminders').select('*').order('at_time')) as Reminder[];
export async function saveReminder(r: Omit<Reminder, 'id'> & { id?: string }) {
  check(await supabase.from('tayad_reminders').upsert(r.id ? r : { ...r, id: undefined }));
}
export const deleteReminder = async (id: string) => void check(await supabase.from('tayad_reminders').delete().eq('id', id));

export const getClasses = async () => check(await supabase.from('tayad_classes').select('*').order('day').order('starts')) as ClassRow[];
export async function saveClass(c: Omit<ClassRow, 'id'> & { id?: string }) {
  check(await supabase.from('tayad_classes').upsert(c.id ? c : { ...c, id: undefined }));
}
export const deleteClass = async (id: string) => void check(await supabase.from('tayad_classes').delete().eq('id', id));
/** Saves an imported timetable. A dated schedule replaces only that course's earlier one; weekly classes replace or join the week. */
export async function saveTimetable(t: Timetable, replaceWeek: boolean) {
  const old = await getClasses();
  const gone = old.filter((c) => (t.kind === 'dated' ? c.on_date && (c.course ?? null) === t.course : replaceWeek && !c.on_date)).map((c) => c.id);
  // Add first, so a dropped connection never leaves you with nothing.
  if (t.classes.length) check(await supabase.from('tayad_classes').insert(t.classes.map(({ cohort: _, ...c }) => c)));
  for (let i = 0; i < gone.length; i += 100) check(await supabase.from('tayad_classes').delete().in('id', gone.slice(i, i + 100)));
}

/** Your "Read next" list, shared between phone and laptop. */
export async function getReadNext(): Promise<string[]> {
  const row = check(await supabase.from('tayad_settings').select('read_next').maybeSingle()) as { read_next: string[] } | null;
  return row?.read_next ?? [];
}
export const saveReadNext = (ids: string[]) => saveSettings({ read_next: ids } as Partial<Settings>);
