// Laptop: Chrome and Edge can remember a folder you pick (File System Access). Other browsers
// can read a picked folder for this visit only.
import { get, set, del } from 'idb-keyval';
import type { FileReader, Folder, LocalFile } from './types';

const KEY = 'tayad-folders';
type Saved = { id: string; name: string; handle: FileSystemDirectoryHandle };

export const canRememberFolders = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

async function saved(): Promise<Saved[]> {
  try {
    return ((await get(KEY)) as Saved[] | undefined) ?? [];
  } catch {
    return [];
  }
}

export async function webFolders(): Promise<(Folder & { needsPermission: boolean })[]> {
  const out = [];
  for (const s of await saved()) {
    let state: PermissionState = 'prompt';
    try {
      state = await (s.handle as unknown as { queryPermission(o: object): Promise<PermissionState> }).queryPermission({ mode: 'read' });
    } catch {
      /* older browser */
    }
    out.push({ id: s.id, name: s.name, kind: 'fsa' as const, needsPermission: state !== 'granted' });
  }
  return [...out, ...sessionFolders.map((f) => ({ id: f.id, name: f.name, kind: 'session' as const, needsPermission: false }))];
}

export async function addWebFolder(): Promise<Folder> {
  const handle = await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'read', id: 'tayad-notes' });
  const list = await saved();
  for (const s of list) if (await s.handle.isSameEntry(handle)) return { id: s.id, name: s.name, kind: 'fsa' };
  const f = { id: crypto.randomUUID(), name: handle.name, handle };
  await set(KEY, [...list, f]);
  return { id: f.id, name: f.name, kind: 'fsa' };
}

/** Browsers ask again after a restart; this must run from a tap. */
export async function allowWebFolder(id: string): Promise<boolean> {
  const s = (await saved()).find((x) => x.id === id);
  if (!s) return false;
  const h = s.handle as unknown as { requestPermission(o: object): Promise<PermissionState> };
  return (await h.requestPermission({ mode: 'read' })) === 'granted';
}

export async function forgetWebFolder(id: string) {
  const list = await saved();
  const rest = list.filter((s) => s.id !== id);
  if (rest.length) await set(KEY, rest);
  else await del(KEY);
  sessionFolders = sessionFolders.filter((f) => f.id !== id);
}

/** Folders picked with a plain file input (no folder memory): kept for this visit. */
let sessionFolders: { id: string; name: string; files: File[] }[] = [];
export function addSessionFolder(files: FileList | File[]): Folder | null {
  const arr = Array.from(files);
  if (!arr.length) return null;
  const name = (arr[0].webkitRelativePath || arr[0].name).split('/')[0] || 'Picked files';
  const f = { id: crypto.randomUUID(), name, files: arr };
  sessionFolders.push(f);
  return { id: f.id, name, kind: 'session' };
}

export async function listWebFiles(folderId: string, onCount?: (n: number) => void): Promise<LocalFile[]> {
  const session = sessionFolders.find((f) => f.id === folderId);
  if (session) {
    return session.files.map((file) => ({
      folderId,
      path: file.webkitRelativePath || file.name,
      name: file.name,
      size: file.size,
      modified: file.lastModified,
      ref: file,
    }));
  }
  const s = (await saved()).find((x) => x.id === folderId);
  if (!s) return [];
  const out: LocalFile[] = [];
  async function walk(dir: FileSystemDirectoryHandle, prefix: string) {
    for await (const entry of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
      if (entry.name.startsWith('.')) continue;
      const path = `${prefix}/${entry.name}`;
      if (entry.kind === 'directory') await walk(entry as FileSystemDirectoryHandle, path);
      else {
        const handle = entry as FileSystemFileHandle;
        const file = await handle.getFile();
        out.push({ folderId, path, name: entry.name, size: file.size, modified: file.lastModified, ref: handle });
        if (out.length % 25 === 0) onCount?.(out.length);
      }
    }
  }
  await walk(s.handle, s.name);
  onCount?.(out.length);
  return out;
}

export async function webReader(ref: FileSystemFileHandle | File): Promise<FileReader> {
  const file = ref instanceof File ? ref : await ref.getFile();
  return {
    size: file.size,
    read: async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer()),
    blob: async (type) => (type ? new Blob([file], { type }) : file),
  };
}
