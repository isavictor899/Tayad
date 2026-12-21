import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { thisDevice } from './lib/device';
import { listFolders } from './lib/files';
import { loadLibrary, localIndex, scan, type Copy, type Device, type LibFile, type Progress, type ScanProgress } from './lib/library';
import { CONFIDENT } from './lib/sorter';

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
  lastScan: { added: number; found: number; folders: number } | null;
  hasFolders: boolean | null;
  reload: () => Promise<void>;
  rescan: () => Promise<void>;
  /** Is the file on this device? */
  here: (f: LibFile) => boolean;
  /** Names of other devices that have it. */
  elsewhere: (f: LibFile) => string[];
  toSort: LibFile[];
  patchFile: (id: string, patch: Partial<LibFile>) => void;
  patchProgress: (fileId: string, patch: Partial<Progress>) => void;
}

const Ctx = createContext<LibraryState | null>(null);
export const useLibrary = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('No library');
  return v;
};

export function LibraryProvider({ children }: { children: ReactNode }) {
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
  const filesRef = useRef<LibFile[]>([]);

  const reload = useCallback(async () => {
    try {
      const [d, lib] = await Promise.all([thisDevice(), loadLibrary()]);
      setDeviceId(d.id);
      filesRef.current = lib.files;
      setFiles(lib.files);
      setCopies(lib.copies);
      setProgress(new Map(lib.progress.map((p) => [p.file_id, p])));
      setDevices(lib.devices);
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoaded(true);
    }
  }, []);

  const scanningRef = useRef(false);
  const rescan = useCallback(async () => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    try {
      const folders = await listFolders();
      setHasFolders(folders.length > 0);
      if (!folders.some((f) => !f.needsPermission)) return;
      const r = await scan(filesRef.current, (p) => {
        setScanning(p);
        if (p.phase === 'sorting' || p.phase === 'saving' || p.phase === 'done') setIndexed(true);
      });
      setLastScan(r);
      await reload();
    } catch (e) {
      setError(e);
    } finally {
      scanningRef.current = false;
      setScanning(null);
      setIndexed(true);
    }
  }, [reload]);

  useEffect(() => {
    reload().then(() => rescan());
  }, [reload, rescan]);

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
  }, [files, copies, progress, devices, deviceId, loaded, error, indexed, scanning, lastScan, hasFolders, reload, rescan]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
