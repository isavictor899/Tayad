// The library: every distinct file on any of your devices, where it's shelved, and where you are in it.
import { get, set } from 'idb-keyval';
import { thisDevice } from './device';
import { fingerprint, listFiles, listFolders, readerFor, type LocalFile } from './files';
import { firstText } from './firstText';
import { TayadFiles } from './files/android';
import { withTimeout } from './timeout';
import { CONFIDENT, sortFile, type FileKind } from './sorter';
import { STORAGE_KEY, SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';
import type { ClinicalKind, Section } from './units';

export interface LibFile {
  id: string;
  fingerprint: string;
  title: string;
  file_name: string;
  ext: string;
  size: number;
  section: Section;
  unit: string | null;
  clinical: ClinicalKind | null;
  kind: FileKind;
  confidence: number;
  reason: string | null;
  user_filed: boolean;
  pages: number | null;
  created_at: string;
}
export interface Copy {
  file_id: string;
  device_id: string;
  path: string;
}
export interface Progress {
  file_id: string;
  position: number;
  total: number | null;
  status: 'reading' | 'done';
  seconds: number;
  last_opened_at: string;
}
export interface Device {
  id: string;
  name: string;
  platform: 'android' | 'web';
  last_seen: string;
}

const check = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

/** Reads everything in pages (Supabase returns at most 1000 rows per request). */
async function all<T>(table: string, columns = '*'): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await supabase.from(table).select(columns).range(from, from + 999)) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export async function loadLibrary() {
  const [files, copies, progress, devices] = await Promise.all([
    all<LibFile>('tayad_files'),
    all<Copy>('tayad_file_copies', 'file_id, device_id, path'),
    all<Progress>('tayad_progress', 'file_id, position, total, status, seconds, last_opened_at'),
    all<Device>('tayad_devices', 'id, name, platform, last_seen'),
  ]);
  return { files, copies, progress, devices };
}

/** "acutekidneyinjury-150410150914-conversion-gate01.ppt" → "Acute kidney injury" style clean-up. */
export function cleanTitle(fileName: string): string {
  let t = fileName
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/-\d{6,}[-\w]*$/i, '') // slideshare ids
    .replace(/[-_ ]?(conversion-gate\d+|phpapp\d+|wps office|\( ?pdfdrive ?\)|\[autosaved\]|medicalstudyzone\.com|\[pdf\]|\[unitedvrg\])/gi, '')
    .replace(/\s*\(\d+\)/g, '')
    .replace(/[_]+/g, ' ')
    .replace(/(?<=\S)-(?=\S)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Run-together words from slide sites: split only known long words is risky; leave as is.
  if (t === t.toUpperCase() && /[A-Z]{3}/.test(t)) t = t.charAt(0) + t.slice(1).toLowerCase();
  return t || fileName;
}

export const SKIP_ENTIRELY = /(^~\$|^~wrl|^\.|desktop\.ini$|thumbs\.db$|\.tmp$|\.lnk$)/i;

type CacheEntry = { size: number; modified: number; fp: string };
const CACHE = 'tayad-scan-cache';

export interface ScanProgress {
  phase: 'listing' | 'reading' | 'sorting' | 'saving' | 'deep' | 'done';
  done: number;
  total: number;
  folder?: string;
}
export interface ScanResult {
  added: number;
  found: number;
  folders: number;
  resorted: number;
  error?: string;
}

/** Local files on this device, by fingerprint. */
export const localIndex = new Map<string, LocalFile>();

/** Path inside the picked folder, without the folder's own name (what the sorter expects). */
export const relPath = (lf: { path: string; name: string }) => lf.path.split('/').slice(1).join('/') || lf.name;
const deepest = <T extends { path: string }>(list: T[]) => [...list].sort((a, b) => b.path.split('/').length - a.path.split('/').length)[0];
const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');

function rowFor(fp: string, lf: LocalFile): Omit<LibFile, 'id' | 'created_at'> {
  const r = sortFile({ path: relPath(lf), size: lf.size });
  return {
    fingerprint: fp,
    title: cleanTitle(lf.name),
    file_name: lf.name,
    ext: extOf(lf.name),
    size: lf.size,
    section: r.section,
    unit: r.unit,
    clinical: r.clinical ?? null,
    kind: r.kind,
    confidence: r.confidence,
    reason: r.reason,
    user_filed: false,
    pages: null,
  };
}

/**
 * Laptop (and phones without the background sort): looks through the connected folders, recognises
 * each file, sorts new ones by folder and name, and saves every 40 files, so stopping half-way loses
 * almost nothing. Reading first pages of unclear files is a separate, later step (deepSort).
 */
export async function scan(known: LibFile[], onProgress: (p: ScanProgress) => void): Promise<ScanResult> {
  const device = await thisDevice();
  const folders = (await listFolders()).filter((f) => !f.needsPermission);
  const found: LocalFile[] = [];
  let allListed = true;
  for (const f of folders) {
    onProgress({ phase: 'listing', done: found.length, total: 0, folder: f.name });
    try {
      const files = await listFiles(f, (n) => onProgress({ phase: 'listing', done: found.length + n, total: 0, folder: f.name }));
      if (!files.length) allListed = false;
      found.push(...files.filter((x) => !SKIP_ENTIRELY.test(x.name) && x.size > 0));
    } catch {
      allListed = false;
    }
  }

  let cache: Record<string, CacheEntry> = {};
  try {
    cache = ((await get(CACHE)) as Record<string, CacheEntry> | undefined) ?? {};
  } catch {
    /* no cache */
  }
  const fresh: Record<string, CacheEntry> = {};
  const byFp = new Map<string, LocalFile[]>();
  let i = 0;
  let computed = 0;
  for (const lf of found) {
    if (i++ % 10 === 0) onProgress({ phase: 'reading', done: i, total: found.length });
    const key = `${lf.folderId}|${lf.path}`;
    const c = cache[key];
    let fp = c && c.size === lf.size && c.modified === lf.modified ? c.fp : '';
    if (!fp) {
      try {
        fp = await withTimeout(readerFor(lf.ref, lf.size).then(fingerprint), 15_000, 'Reading a file');
      } catch {
        continue; // unreadable or locked: try again next time
      }
      if (++computed % 100 === 0) await set(CACHE, { ...cache, ...fresh }).catch(() => {});
    }
    fresh[key] = { size: lf.size, modified: lf.modified, fp };
    byFp.set(fp, [...(byFp.get(fp) ?? []), lf]);
  }
  await set(CACHE, fresh).catch(() => {});
  localIndex.clear();
  for (const [fp, list] of byFp) localIndex.set(fp, deepest(list));

  const knownFp = new Map(known.map((k) => [k.fingerprint, k]));
  const idByFp = new Map(known.map((k) => [k.fingerprint, k.id]));
  const saveCopies = async (fps: string[]) => {
    const rows: Copy[] = [];
    for (const fp of fps) {
      const id = idByFp.get(fp);
      if (id) for (const lf of byFp.get(fp)!) rows.push({ file_id: id, device_id: device.id, path: lf.path });
    }
    if (rows.length) check(await supabase.from('tayad_file_copies').upsert(rows.map((r) => ({ ...r, seen_at: new Date().toISOString() })), { onConflict: 'file_id,device_id,path' }));
  };

  // New files: sorted by folder and name (instant), saved 40 at a time.
  const newFps = [...byFp.keys()].filter((fp) => !knownFp.has(fp));
  let added = 0;
  for (let k = 0; k < newFps.length; k += 40) {
    const chunk = newFps.slice(k, k + 40);
    const rows = chunk.map((fp) => rowFor(fp, deepest(byFp.get(fp)!)));
    const inserted = check(await supabase.from('tayad_files').upsert(rows, { onConflict: 'user_id,fingerprint', ignoreDuplicates: true }).select('id, fingerprint')) as { id: string; fingerprint: string }[];
    for (const r of inserted) idByFp.set(r.fingerprint, r.id);
    added += inserted.length;
    const missing = chunk.filter((fp) => !idByFp.has(fp));
    if (missing.length) {
      const got = check(await supabase.from('tayad_files').select('id, fingerprint').in('fingerprint', missing)) as { id: string; fingerprint: string }[];
      for (const g of got) idByFp.set(g.fingerprint, g.id);
    }
    await saveCopies(chunk);
    onProgress({ phase: 'sorting', done: Math.min(k + 40, newFps.length), total: newFps.length });
  }

  // Files sorted before the rules improved (e.g. Radiology added) move to their better shelf.
  // Never anything you filed yourself, or anything sorted from its first pages.
  let resorted = 0;
  for (const [fp, list] of byFp) {
    const k = knownFp.get(fp);
    if (!k || k.user_filed || k.reason?.startsWith('First page')) continue;
    const r = sortFile({ path: relPath(deepest(list)), size: k.size, pages: k.pages ?? undefined });
    if (r.section === k.section && r.unit === k.unit && (r.clinical ?? null) === k.clinical && r.kind === k.kind) continue;
    check(await supabase.from('tayad_files').update({ section: r.section, unit: r.unit, clinical: r.clinical ?? null, kind: r.kind, confidence: r.confidence, reason: r.reason, updated_at: new Date().toISOString() }).eq('id', k.id).eq('user_filed', false));
    resorted++;
  }

  // Which files this device has, and where.
  const knownHere = [...byFp.keys()].filter((fp) => knownFp.has(fp));
  for (let k = 0; k < knownHere.length; k += 400) await saveCopies(knownHere.slice(k, k + 400));
  if (allListed) {
    const here = new Set<string>();
    for (const [fp, list] of byFp) for (const lf of list) here.add(`${idByFp.get(fp)}|${lf.path}`);
    const mine = (await all<Copy>('tayad_file_copies', 'file_id, device_id, path')).filter((c) => c.device_id === device.id);
    for (const c of mine) if (!here.has(`${c.file_id}|${c.path}`)) check(await supabase.from('tayad_file_copies').delete().eq('device_id', device.id).eq('file_id', c.file_id).eq('path', c.path));
  }

  onProgress({ phase: 'done', done: found.length, total: found.length });
  return { added, found: byFp.size, folders: folders.length, resorted };
}

/** Phone: which file (by fingerprint) is behind each address. */
export const nativeFiles = new Map<string, string>();

/** Phone: fills the local index from the background sort's list of recognised files. */
export async function loadNativeIndex() {
  const { files } = await TayadFiles.localIndex();
  localIndex.clear();
  nativeFiles.clear();
  const byFp = new Map<string, LocalFile[]>();
  for (const f of files) {
    if (!f.fp) continue;
    nativeFiles.set(f.uri, f.fp);
    const name = f.path.split('/').pop() ?? f.path;
    byFp.set(f.fp, [...(byFp.get(f.fp) ?? []), { folderId: '', path: f.path, name, size: f.size, modified: 0, ref: f.uri }]);
  }
  for (const [fp, list] of byFp) localIndex.set(fp, deepest(list));
}

/** Phone: hands Tayad's address and this phone's id to the background sort, then runs it. */
export async function startNativeSync(): Promise<void> {
  const device = await thisDevice();
  await TayadFiles.configure({ url: SUPABASE_URL, key: SUPABASE_KEY, storageKey: STORAGE_KEY, deviceId: device.id });
  await TayadFiles.syncNow();
}
export const nativeSyncStatus = () => TayadFiles.syncStatus();

const TRIED = 'tayad-deep-tried';
const READABLE = ['pdf', 'docx', 'pptx', 'txt', 'md'];

/**
 * Reads the first pages of files Tayad isn't sure about and sorts them again by what they say.
 * `force` (the "Look deeper" button) re-reads everything in To sort, 3 pages each, even if tried before.
 */
export async function deepSort(files: LibFile[], onProgress: (p: ScanProgress) => void, opts: { force?: boolean; onUpdate?: (id: string, patch: Partial<LibFile>) => void } = {}): Promise<number> {
  let tried = new Set<string>();
  try {
    tried = new Set(((await get(TRIED)) as string[] | undefined) ?? []);
  } catch {
    /* none */
  }
  const todo = files.filter(
    (f) =>
      !f.user_filed &&
      f.section !== 'skip' &&
      (f.confidence < CONFIDENT || (f.section === 'notes' && !f.unit)) &&
      READABLE.includes(f.ext) &&
      localIndex.has(f.fingerprint) &&
      (opts.force || !tried.has(f.fingerprint)) &&
      !(f.ext === 'pptx' && f.size > 60e6) &&
      !(f.ext === 'docx' && f.size > 25e6),
  );
  let improved = 0;
  for (let i = 0; i < todo.length; i++) {
    const f = todo[i];
    onProgress({ phase: 'deep', done: i, total: todo.length });
    const lf = localIndex.get(f.fingerprint)!;
    let patch: Partial<LibFile> | null = null;
    try {
      const t = await withTimeout(readerFor(lf.ref, lf.size).then((r) => firstText(f.ext, r, opts.force ? 3 : 2)), 30_000, 'Reading the first pages');
      const words = t.text.replace(/\s+/g, ' ').trim();
      if (!words) {
        patch = { reason: 'No readable text in the first pages (a scan or photo?)', pages: t.pages ?? f.pages };
      } else {
        const r = sortFile({ path: relPath(lf), size: f.size, text: words, pages: t.pages });
        if (r.section === 'skip') {
          // Its name says it isn't notes, but you added it or put it back yourself: leave it for you to place.
          patch = { pages: t.pages ?? f.pages };
        } else if (r.unit || r.section !== 'notes') {
          if (r.confidence >= f.confidence) {
            patch = { section: r.section, unit: r.unit, clinical: r.clinical ?? null, kind: r.kind, confidence: r.confidence, reason: r.reason, pages: t.pages ?? f.pages };
            if (r.confidence >= CONFIDENT) improved++;
          }
        } else {
          patch = { reason: 'First pages don’t match any unit: may not be study notes', pages: t.pages ?? f.pages };
        }
      }
    } catch (e) {
      patch = { reason: e instanceof Error && /too long/.test(e.message) ? 'Too slow to read; open it to check' : 'Could not read this file' };
    }
    tried.add(f.fingerprint);
    if (patch) {
      try {
        check(await supabase.from('tayad_files').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', f.id).eq('user_filed', false));
        opts.onUpdate?.(f.id, patch);
      } catch {
        /* next time */
      }
    }
    if (i % 5 === 4) await set(TRIED, [...tried]).catch(() => {});
  }
  await set(TRIED, [...tried]).catch(() => {});
  onProgress({ phase: 'done', done: todo.length, total: todo.length });
  return improved;
}

/** Takes a file out of Tayad for good. The file itself stays where it is. */
export async function removeFromApp(ids: string | string[]) {
  const list = Array.isArray(ids) ? ids : [ids];
  for (let i = 0; i < list.length; i += 200) {
    check(await supabase.from('tayad_files').update({ section: 'skip', unit: null, clinical: null, user_filed: true, confidence: 1, reason: REMOVED, updated_at: new Date().toISOString() }).in('id', list.slice(i, i + 200)));
  }
}

/** Files whose first pages matched no unit or had no readable text: likely not study notes. */
export const looksUnrelated = (f: Pick<LibFile, 'reason'>) => /don’t match any unit|No readable text/.test(f.reason ?? '');
export const REMOVED = 'Removed by you';

export async function refile(id: string, patch: Partial<Pick<LibFile, 'section' | 'unit' | 'clinical' | 'kind' | 'title'>>) {
  check(await supabase.from('tayad_files').update({ ...patch, user_filed: true, confidence: 1, updated_at: new Date().toISOString() }).eq('id', id));
}

/** Undo: put a file back exactly where it was, including whether Tayad or you had placed it. */
export async function putBack(f: LibFile) {
  const { section, unit, clinical, kind, title, reason, confidence, user_filed } = f;
  check(await supabase.from('tayad_files').update({ section, unit, clinical, kind, title, reason, confidence, user_filed }).eq('id', f.id));
}

export async function logReading(file: LibFile, seconds: number, position: number, total: number | null) {
  check(await supabase.rpc('tayad_log_reading', { p_file: file.id, p_unit: file.unit, p_seconds: Math.round(seconds), p_position: position, p_total: total }));
}

export async function setStatus(fileId: string, status: 'reading' | 'done') {
  check(await supabase.from('tayad_progress').upsert({ file_id: fileId, status, last_opened_at: new Date().toISOString() }, { onConflict: 'user_id,file_id' }));
}

export async function forgetProgress(fileId: string) {
  check(await supabase.from('tayad_progress').delete().eq('file_id', fileId));
}

/** Seconds read per unit per day, for the last `days` days. */
export async function readingLog(days = 28): Promise<{ day: string; unit: string | null; seconds: number; file_id: string }[]> {
  const since = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 10);
  return check(await supabase.from('tayad_reading_log').select('day, unit, seconds, file_id').gte('day', since).limit(5000)) as never;
}
