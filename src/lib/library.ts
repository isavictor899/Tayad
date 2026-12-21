// The library: every distinct file on any of your devices, where it's shelved, and where you are in it.
import { get, set } from 'idb-keyval';
import { thisDevice } from './device';
import { fingerprint, listFiles, listFolders, readerFor, type LocalFile } from './files';
import { firstText } from './firstText';
import { CONFIDENT, sortFile, type FileKind } from './sorter';
import { supabase } from './supabase';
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
  phase: 'listing' | 'reading' | 'sorting' | 'saving' | 'done';
  done: number;
  total: number;
  folder?: string;
}

/** Local files on this device, by fingerprint (filled by the last scan). */
export const localIndex = new Map<string, LocalFile>();

/**
 * Looks through every connected folder on this device, recognises each file, sorts the new ones,
 * and records which files this device has. Your own filing is never overwritten.
 */
export async function scan(known: LibFile[], onProgress: (p: ScanProgress) => void): Promise<{ added: number; found: number; folders: number }> {
  const device = await thisDevice();
  const folders = (await listFolders()).filter((f) => !f.needsPermission);
  const found: LocalFile[] = [];
  for (const f of folders) {
    onProgress({ phase: 'listing', done: found.length, total: 0, folder: f.name });
    const files = await listFiles(f, (n) => onProgress({ phase: 'listing', done: found.length + n, total: 0, folder: f.name }));
    found.push(...files.filter((x) => !SKIP_ENTIRELY.test(x.name) && x.size > 0));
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
  for (const lf of found) {
    onProgress({ phase: 'reading', done: i++, total: found.length });
    const key = `${lf.folderId}|${lf.path}`;
    const c = cache[key];
    let fp = c && c.size === lf.size && c.modified === lf.modified ? c.fp : '';
    if (!fp) {
      try {
        fp = await fingerprint(await readerFor(lf.ref, lf.size));
      } catch {
        continue; // unreadable (moved or locked): try again next time
      }
    }
    fresh[key] = { size: lf.size, modified: lf.modified, fp };
    byFp.set(fp, [...(byFp.get(fp) ?? []), lf]);
  }
  try {
    await set(CACHE, fresh);
  } catch {
    /* storage full */
  }

  localIndex.clear();
  for (const [fp, list] of byFp) localIndex.set(fp, list[0]);

  // New files: sort by name and folder; read the first page only when the name isn't enough.
  const knownFp = new Map(known.map((k) => [k.fingerprint, k]));
  const newFps = [...byFp.keys()].filter((fp) => !knownFp.has(fp));
  const rows: Omit<LibFile, 'id' | 'created_at'>[] = [];
  let j = 0;
  for (const fp of newFps) {
    onProgress({ phase: 'sorting', done: j++, total: newFps.length });
    const copies = byFp.get(fp)!;
    // Prefer the copy in the most telling folder (deepest path).
    const lf = [...copies].sort((a, b) => b.path.split('/').length - a.path.split('/').length)[0];
    const ext = lf.name.includes('.') ? lf.name.split('.').pop()!.toLowerCase() : '';
    const relPath = lf.path.split('/').slice(1).join('/') || lf.name; // drop the connected folder's own name
    let r = sortFile({ path: relPath, size: lf.size });
    let pages: number | null = null;
    if (r.section !== 'skip' && (r.confidence < CONFIDENT || ext === 'pdf') && ['pdf', 'docx', 'pptx'].includes(ext)) {
      const t = await firstText(ext, await readerFor(lf.ref, lf.size));
      pages = t.pages ?? null;
      if (r.confidence < CONFIDENT && t.text.trim()) r = sortFile({ path: relPath, size: lf.size, text: t.text, pages: t.pages });
      else if (t.pages) r = sortFile({ path: relPath, size: lf.size, pages: t.pages });
    }
    rows.push({
      fingerprint: fp,
      title: cleanTitle(lf.name),
      file_name: lf.name,
      ext,
      size: lf.size,
      section: r.section,
      unit: r.unit,
      clinical: r.clinical ?? null,
      kind: r.kind,
      confidence: r.confidence,
      reason: r.reason,
      user_filed: false,
      pages,
    });
  }

  onProgress({ phase: 'saving', done: 0, total: rows.length });
  const inserted: LibFile[] = [];
  for (let k = 0; k < rows.length; k += 200) {
    inserted.push(...(check(await supabase.from('tayad_files').upsert(rows.slice(k, k + 200), { onConflict: 'user_id,fingerprint', ignoreDuplicates: true }).select()) as LibFile[]));
    onProgress({ phase: 'saving', done: Math.min(k + 200, rows.length), total: rows.length });
  }

  // Which files this device has, and where.
  const idByFp = new Map<string, string>([...known.map((k) => [k.fingerprint, k.id] as [string, string]), ...inserted.map((k) => [k.fingerprint, k.id] as [string, string])]);
  // Another device may have added some of the same files a moment ago.
  const missing = newFps.filter((fp) => !idByFp.has(fp));
  for (let k = 0; k < missing.length; k += 200) {
    const got = check(await supabase.from('tayad_files').select('id, fingerprint').in('fingerprint', missing.slice(k, k + 200))) as { id: string; fingerprint: string }[];
    for (const g of got) idByFp.set(g.fingerprint, g.id);
  }
  const copyRows: Copy[] = [];
  for (const [fp, list] of byFp) {
    const id = idByFp.get(fp);
    if (id) for (const lf of list) copyRows.push({ file_id: id, device_id: device.id, path: lf.path });
  }
  check(await supabase.from('tayad_file_copies').delete().eq('device_id', device.id));
  for (let k = 0; k < copyRows.length; k += 500) check(await supabase.from('tayad_file_copies').insert(copyRows.slice(k, k + 500)));

  onProgress({ phase: 'done', done: found.length, total: found.length });
  return { added: inserted.length, found: byFp.size, folders: folders.length };
}

export async function refile(id: string, patch: Partial<Pick<LibFile, 'section' | 'unit' | 'clinical' | 'kind' | 'title'>>) {
  check(await supabase.from('tayad_files').update({ ...patch, user_filed: true, confidence: 1, updated_at: new Date().toISOString() }).eq('id', id));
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
