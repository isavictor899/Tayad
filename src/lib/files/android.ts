// Phone: the TayadFiles plugin in android/app (folders picked once, read in place).
import { registerPlugin } from '@capacitor/core';
import type { FileReader, Folder, LocalFile } from './types';

interface NativeFile {
  uri: string;
  path: string;
  name: string;
  size: number;
  modified: number;
  mime: string;
}
interface TayadFilesPlugin {
  pickFolder(): Promise<{ uri: string; name: string }>;
  /** Android's file picker. `failed` files can't be kept; `full` means Android's limit on single files is reached. */
  pickFiles(): Promise<{ files: string[]; failed: number; full: boolean }>;
  /** Asks to read the phone's whole storage. */
  openStorage(): Promise<{ on: boolean }>;
  listFolders(): Promise<{ folders: { uri: string; name: string; kind: 'folder' | 'file' | 'storage' }[] }>;
  forgetFolder(o: { uri: string }): Promise<void>;
  listFiles(o: { uri: string }): Promise<{ files: NativeFile[] }>;
  read(o: { uri: string; offset: number; length: number }): Promise<{ data: string; bytesRead: number; size: number }>;
  openWith(o: { uri: string; mime?: string }): Promise<void>;
  authGet(o: { key: string }): Promise<{ value: string | null }>;
  authSet(o: { key: string; value: string }): Promise<void>;
  authRemove(o: { key: string }): Promise<void>;
  configure(o: { url: string; key: string; storageKey: string; deviceId: string }): Promise<void>;
  syncNow(): Promise<void>;
  syncStatus(): Promise<NativeSyncStatus>;
  /** Saves what the home screen widget shows (see lib/widget.ts) and redraws it. */
  widgetSet(o: { part: 'classes' | 'reading'; value: string }): Promise<void>;
  localIndex(): Promise<{ files: { uri: string; fp: string; path: string; size: number }[] }>;
}
export interface NativeSyncStatus {
  running: boolean;
  phase: 'idle' | 'listing' | 'reading' | 'sorting' | 'done';
  done: number;
  total: number;
  folder: string;
  finishedAt: number;
  added: number;
  found: number;
  resorted: number;
  error?: string;
}
export const TayadFiles = registerPlugin<TayadFilesPlugin>('TayadFiles');

export async function androidFolders(): Promise<(Folder & { needsPermission: boolean })[]> {
  const { folders } = await TayadFiles.listFolders();
  return folders.map((f) => ({ id: f.uri, name: f.name, kind: f.kind === 'folder' ? ('saf' as const) : f.kind, needsPermission: false }));
}

export async function addAndroidFolder(): Promise<Folder> {
  const f = await TayadFiles.pickFolder();
  return { id: f.uri, name: f.name, kind: 'saf' };
}

export const forgetAndroidFolder = (uri: string) => TayadFiles.forgetFolder({ uri });

export async function listAndroidFiles(folderId: string, folderName: string): Promise<LocalFile[]> {
  const { files } = await TayadFiles.listFiles({ uri: folderId });
  return files.map((f) => ({ folderId, path: `${folderName}/${f.path}`, name: f.name, size: f.size, modified: f.modified, ref: f.uri }));
}

const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const CHUNK = 4 * 1024 * 1024;

/**
 * The app's own address for a file, or for its bytes [start, end): Android streams it from the folder,
 * no copying. Never use a Range header here: WebView would skip to the start twice (see FileRoute.java).
 */
export const fileUrl = (uri: string, start?: number, end?: number) =>
  `/_tayad_file_?u=${encodeURIComponent(uri)}` + (start === undefined ? '' : `&from=${start}&to=${end}`);

async function readViaPlugin(uri: string, start: number, end: number) {
  const parts: Uint8Array[] = [];
  let total = 0;
  for (let at = start; at < end; at += CHUNK) {
    const r = await TayadFiles.read({ uri, offset: at, length: Math.min(CHUNK, end - at) });
    const bytes = fromBase64(r.data);
    parts.push(bytes);
    total += bytes.length;
    if (bytes.length === 0) break;
  }
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) out.set(p, o), (o += p.length);
  return out;
}

let streamOk: boolean | null = null; // does this app build have the file route?

export async function androidReader(uri: string, knownSize?: number): Promise<FileReader> {
  let size = knownSize ?? -1;
  if (size < 0) size = (await TayadFiles.read({ uri, offset: 0, length: 1 })).size;
  const read = async (start: number, end: number): Promise<Uint8Array> => {
    if (end <= start) return new Uint8Array(0);
    if (streamOk !== false) {
      try {
        const res = await fetch(fileUrl(uri, start, end));
        if (res.ok) {
          const buf = new Uint8Array(await res.arrayBuffer());
          // Anything but the exact part asked for would scramble the file: read it the other way instead.
          if (buf.length === end - start) {
            streamOk = true;
            return buf;
          }
        }
        if (streamOk === null) streamOk = false;
      } catch {
        if (streamOk === null) streamOk = false;
      }
    }
    return readViaPlugin(uri, start, end);
  };
  return {
    size,
    read,
    blob: async (type) => {
      if (streamOk !== false) {
        try {
          const res = await fetch(fileUrl(uri));
          if (res.ok) {
            streamOk = true;
            const b = await res.blob();
            return type ? new Blob([b], { type }) : b;
          }
        } catch {
          /* fall back */
        }
      }
      return new Blob([(await readViaPlugin(uri, 0, size)) as BlobPart], { type });
    },
  };
}

export const openWithOtherApp = (uri: string, mime?: string) => TayadFiles.openWith({ uri, mime });
