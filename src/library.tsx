import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import { getReadNext, saveReadNext } from './lib/api';
import { thisDevice } from './lib/device';
import { listFolders } from './lib/files';
import { TayadFiles } from './lib/files/android';
import { deepSort, loadLibrary, loadNativeIndex, localIndex, nativeFiles, nativeSyncStatus, putBack, refile, removeFromApp, REMOVED, scan, startNativeSync, type Copy, type Device, type LibFile, type Progress, type ScanProgress, type ScanResult } from './lib/library';
import { isApp } from './lib/native';
import { supabase } from './lib/supabase';
import { App as CapApp } from '@capacitor/app';
import { CONFIDENT } from './lib/sorter';

export interface AddedFiles {
  ids: string[];
  /** Picked, but not in the library yet (offline, for example). */
  waiting: number;
  /** Android won't let Tayad keep these. */
  failed: number;
  /** Android's limit on single files is reached. */
  full: boolean;
}

export interface LibraryState {
  files: LibFile[];
  byId: Map<string, LibFile>;
  copies: Copy[];
  progress: Map<string, Progress>;
  devices: Device[];
  deviceId: string | null;
  loaded: boolean;
  error: unknown;
  /** Files whose bytes this device can read right now (after a scan this session). */
  indexed: boolean;
  scanning: ScanProgress | null;
  lastScan: ScanResult | null;
  hasFolders: boolean | null;
  reload: () => Promise<void>;
  /** Looks for new files. With `fresh`, starts over once a look that's already under way is done. */
  rescan: (fresh?: boolean) => Promise<void>;
  /** Phone: pick single files, wait until they're in the library, and put them in `unit` if given. */
  addFiles: (unit?: string) => Promise<AddedFiles>;
  /** Read 3 pages of everything in To sort again. */
  lookDeeper: () => Promise<number>;
  remove: (id: string | string[]) => Promise<void>;
  restore: (id: string) => Promise<void>;
  removed: LibFile[];
  /** Is the file on this device? */
  here: (f: LibFile) => boolean;
  /** Names of other devices that have it. */
  elsewhere: (f: LibFile) => string[];
  toSort: LibFile[];
  /** Files you lined up to read, in order. */
  readNext: string[];
  toggleReadNext: (id: string) => boolean;
  /** Undo a move or a removal. */
  undo: (before: LibFile[]) => Promise<void>;
  patchFile: (id: string, patch: Partial<LibFile>) => void;
  patchProgress: (fileId: string, patch: Partial<Progress>) => void;
}

const Ctx = createContext<LibraryState | null>(null);
export const useLibrary = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('No library');
  return v;
};

const SNAPSHOT = 'tayad-library';
const READ_NEXT = 'tayad-read-next:';
interface Snapshot {
  user: string;
  deviceId: string;
  files: LibFile[];
  copies: Copy[];
  progress: Progress[];
  devices: Device[];
}

export function LibraryProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [files, setFiles] = useState<LibFile[]>([]);
  const [copies, setCopies] = useState<Copy[]>([]);
  const [progress, setProgress] = useState<Map<string, Progress>>(new Map());
  const [devices, setDevices] = useState<Device[]>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [indexed, setIndexed] = useState(false);
  const [scanning, setScanning] = useState<ScanProgress | null>(null);
  const [lastScan, setLastScan] = useState<LibraryState['lastScan']>(null);
  const [hasFolders, setHasFolders] = useState<boolean | null>(null);
  const [readNext, setReadNext] = useState<string[]>([]);
  const readNextRef = useRef<string[]>(readNext);
  const filesRef = useRef<LibFile[]>([]);
  const fresh = useRef(false);

  const apply = useCallback((s: Omit<Snapshot, 'user'>) => {
    setDeviceId(s.deviceId);
    filesRef.current = s.files;
    setFiles(s.files);
    setCopies(s.copies);
    setProgress(new Map(s.progress.map((p) => [p.file_id, p])));
    setDevices(s.devices);
  }, []);

  const reload = useCallback(async () => {
    try {
      const [d, lib] = await Promise.all([thisDevice(), loadLibrary()]);
      fresh.current = true;
      const snap = { deviceId: d.id, ...lib };
      apply(snap);
      setError(null);
      void set(SNAPSHOT, { user: userId, ...snap }).catch(() => {});
    } catch (e) {
      // Offline: keep showing the saved library.
      if (!filesRef.current.length) setError(e);
    } finally {
      setLoaded(true);
    }
  }, [userId, apply]);

  const scanningRef = useRef(false);
  const scanOnce = useCallback(async () => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    try {
      const folders = await listFolders();
      setHasFolders(folders.some((f) => f.kind !== 'file'));
      // On the phone, one more run after the last folder goes, so its files stop showing as here.
      if (!folders.some((f) => !f.needsPermission) && !(isApp && localIndex.size)) return;
      if (isApp) {
        // The phone sorts in the background (it keeps going if the app is closed); here we just watch it.
        await loadNativeIndex().catch(() => {});
        setIndexed(true);
        const since = Date.now();
        await startNativeSync();
        let seenRunning = false;
        for (;;) {
          const st = await nativeSyncStatus();
          if (st.running) {
            seenRunning = true;
            setScanning({ phase: st.phase === 'idle' || st.phase === 'done' ? 'listing' : st.phase, done: st.done, total: st.total, folder: st.folder });
          } else if (seenRunning || st.finishedAt >= since || Date.now() - since > 15_000) {
            setLastScan({ added: st.added, found: st.found, folders: folders.filter((f) => f.kind !== 'file').length, resorted: st.resorted, error: st.error });
            break;
          }
          await new Promise((r) => setTimeout(r, 1000));
        }
        await loadNativeIndex().catch(() => {});
      } else {
        const r = await scan(filesRef.current, (p) => {
          setScanning(p);
          if (p.phase === 'sorting' || p.phase === 'saving' || p.phase === 'done') setIndexed(true);
        });
        setLastScan(r);
      }
      await reload();
      setIndexed(true);
      // Then read the first pages of files the names didn't explain (only new ones each time).
      await deepSort(filesRef.current, setScanning, { onUpdate: (id, patch) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f))) });
    } catch (e) {
      setError(e);
    } finally {
      scanningRef.current = false;
      setScanning(null);
      setIndexed(true);
    }
  }, [reload]);

  /** The look that's under way, if any. */
  const flight = useRef<Promise<void> | null>(null);
  const rescan = useCallback(async (fresh = false) => {
    while (fresh && flight.current) await flight.current;
    if (flight.current) return;
    flight.current = scanOnce().finally(() => (flight.current = null));
    await flight.current;
  }, [scanOnce]);

  const lookDeeper = useCallback(async () => {
    if (scanningRef.current) return 0;
    scanningRef.current = true;
    try {
      if (isApp) await loadNativeIndex().catch(() => {});
      const n = await deepSort(filesRef.current, setScanning, { force: true, onUpdate: (id, patch) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f))) });
      await reload();
      return n;
    } finally {
      scanningRef.current = false;
      setScanning(null);
    }
  }, [reload]);

  const remove = useCallback(async (id: string | string[]) => {
    const ids = new Set(Array.isArray(id) ? id : [id]);
    await removeFromApp([...ids]);
    setFiles((fs) => fs.map((f) => (ids.has(f.id) ? { ...f, section: 'skip', unit: null, clinical: null, user_filed: true, confidence: 1, reason: REMOVED } : f)));
  }, []);
  const restore = useCallback(async (id: string) => {
    const { error } = await supabase.from('tayad_files').update({ section: 'notes', user_filed: false, confidence: 0, reason: 'Put back by you' }).eq('id', id);
    if (error) throw new Error(error.message);
    setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, section: 'notes', user_filed: false, confidence: 0, reason: 'Put back by you' } : f)));
  }, []);

  const addFiles = useCallback(
    async (unit?: string): Promise<AddedFiles> => {
      const { files: picked, failed, full } = await TayadFiles.pickFiles();
      // Twice at most: the first can end up watching a background run that began before the pick.
      if (picked.length) await rescan(true);
      if (picked.some((u) => !nativeFiles.has(u))) await rescan(true);
      const byFp = new Map(filesRef.current.map((f) => [f.fingerprint, f]));
      const got = new Map(picked.flatMap((u) => byFp.get(nativeFiles.get(u) ?? '') ?? []).map((f) => [f.id, f]));
      for (const f of got.values()) {
        if (unit) {
          const patch = { section: f.section === 'skip' ? ('notes' as const) : f.section, unit };
          await refile(f.id, patch);
          setFiles((fs) => fs.map((x) => (x.id === f.id ? { ...x, ...patch, user_filed: true, confidence: 1 } : x)));
        } else if (f.reason === REMOVED) await restore(f.id); // taken out before, wanted again now
      }
      return { ids: [...got.keys()], waiting: picked.filter((u) => !byFp.has(nativeFiles.get(u) ?? '')).length, failed, full };
    },
    [rescan, restore],
  );

  const undo = useCallback(async (before: LibFile[]) => {
    for (const f of before) await putBack(f);
    const old = new Map(before.map((f) => [f.id, f]));
    setFiles((fs) => fs.map((f) => old.get(f.id) ?? f));
  }, []);

  useEffect(() => {
    const start = readNextRef.current;
    // The saved list first, then the shared one, unless you've changed it in the meantime.
    const show = (v: string[]) => {
      if (readNextRef.current !== start && readNextRef.current !== shown) return;
      shown = readNextRef.current = v;
      setReadNext(v);
    };
    let shown: string[] = start;
    get(READ_NEXT + userId).then((v: string[] | undefined) => v && shown === start && show(v), () => {});
    getReadNext().then((v) => (show(v), void set(READ_NEXT + userId, readNextRef.current)), () => {});
  }, [userId]);
  const toggleReadNext = useCallback(
    (id: string) => {
      const cur = readNextRef.current;
      const add = !cur.includes(id);
      const next = add ? [...cur, id] : cur.filter((x) => x !== id);
      readNextRef.current = next;
      setReadNext(next);
      void set(READ_NEXT + userId, next).catch(() => {});
      void saveReadNext(next).catch(() => {});
      return add;
    },
    [userId],
  );

  // Start-up: show the library as it was last time straight away, find this phone's files at the same
  // moment, and fetch the fresh library and look for new files in the background.
  useEffect(() => {
    (async () => {
      const snap = (await get(SNAPSHOT).catch(() => undefined)) as Snapshot | undefined;
      if (snap && snap.user === userId && !fresh.current) {
        apply(snap);
        setLoaded(true);
      }
      if (isApp) void loadNativeIndex().then(() => setIndexed(true), () => {});
      if (snap && snap.user === userId) {
        void reload();
        void rescan();
      } else {
        await reload();
        void rescan();
      }
    })();
  }, [userId, apply, reload, rescan]);

  // Keep looking for new files: on the phone each time the app comes back (plus every 15 minutes in the
  // background), on the laptop every 3 minutes while Tayad is open.
  useEffect(() => {
    if (isApp) {
      const sub = CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          supabase.auth.startAutoRefresh();
          void rescan();
        } else supabase.auth.stopAutoRefresh();
      });
      return () => void sub.then((x) => x.remove());
    }
    const t = window.setInterval(() => document.visibilityState === 'visible' && void rescan(), 3 * 60_000);
    return () => window.clearInterval(t);
  }, [rescan]);

  const value = useMemo<LibraryState>(() => {
    const byId = new Map(files.map((f) => [f.id, f]));
    const deviceName = new Map(devices.map((d) => [d.id, d.name]));
    const copiesOf = new Map<string, Copy[]>();
    for (const c of copies) copiesOf.set(c.file_id, [...(copiesOf.get(c.file_id) ?? []), c]);
    return {
      files,
      byId,
      copies,
      progress,
      devices,
      deviceId,
      loaded,
      error,
      indexed,
      scanning,
      lastScan,
      hasFolders,
      reload,
      rescan,
      addFiles,
      lookDeeper,
      remove,
      restore,
      readNext,
      toggleReadNext,
      undo,
      removed: files.filter((f) => f.reason === REMOVED),
      here: (f) => localIndex.has(f.fingerprint) || (copiesOf.get(f.id) ?? []).some((c) => c.device_id === deviceId),
      elsewhere: (f) => [...new Set((copiesOf.get(f.id) ?? []).filter((c) => c.device_id !== deviceId).map((c) => deviceName.get(c.device_id) ?? 'another device'))],
      toSort: files.filter((f) => f.section !== 'skip' && !f.user_filed && (f.confidence < CONFIDENT || (f.section === 'notes' && !f.unit))),
      patchFile: (id, patch) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f))),
      patchProgress: (fileId, patch) =>
        setProgress((m) => {
          const next = new Map(m);
          const cur = next.get(fileId) ?? { file_id: fileId, position: 1, total: null, status: 'reading' as const, seconds: 0, last_opened_at: new Date().toISOString() };
          next.set(fileId, { ...cur, ...patch });
          return next;
        }),
    };
  }, [files, copies, progress, devices, deviceId, loaded, error, indexed, scanning, lastScan, hasFolders, reload, rescan, addFiles, lookDeeper, remove, restore, readNext, toggleReadNext, undo]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
