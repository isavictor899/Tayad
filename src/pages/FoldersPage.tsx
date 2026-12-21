import { useEffect, useState } from 'react';
import { useLibrary } from '../library';
import { addFolder, forgetFolder, listFolders, type Folder } from '../lib/files';
import { addSessionFolder, allowWebFolder, canRememberFolders } from '../lib/files/web';
import { isApp } from '../lib/native';
import { FileList, sizeText } from '../components/Files';
import { ErrorNote, Head, Icon } from '../components/ui';
import { ScanBanner } from './HomePage';

export function FoldersPage() {
  const lib = useLibrary();
  const [folders, setFolders] = useState<(Folder & { needsPermission: boolean })[]>([]);
  const [error, setError] = useState<unknown>(null);
  const refresh = () => listFolders().then(setFolders).catch(setError);
  useEffect(() => {
    refresh();
  }, [lib.lastScan]);

  const add = async () => {
    setError(null);
    try {
      await addFolder();
      await refresh();
      await lib.rescan();
    } catch (e) {
      if (!(e instanceof Error && /abort|cancel/i.test(e.message + e.name))) setError(e);
    }
  };
  const allow = async (f: Folder) => {
    if (await allowWebFolder(f.id)) {
      await refresh();
      await lib.rescan();
    }
  };
  const forget = async (f: Folder) => {
    if (!confirm(`Stop watching “${f.name}”? Your files aren't touched; Tayad just stops looking there.`)) return;
    await forgetFolder(f);
    await refresh();
    await lib.rescan();
  };
  const onSessionPick = async (files: FileList | null) => {
    if (!files?.length) return;
    addSessionFolder(files);
    await refresh();
    await lib.rescan();
  };

  const notHere = lib.files.filter((f) => f.section !== 'skip' && !lib.here(f));
  const hereCount = lib.files.filter((f) => lib.here(f)).length;
  const thisName = lib.devices.find((d) => d.id === lib.deviceId)?.name ?? (isApp ? 'Phone' : 'This computer');

  return (
    <>
      <Head eyebrow="Folders" title="Where your notes are" sub="Tayad reads these folders and sorts what's inside. It never changes, moves or uploads your files." />
      <ErrorNote error={error} />
      <ScanBanner />
      <section className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>
            <Icon name={isApp ? 'phone' : 'laptop'} size={18} /> {thisName}
          </strong>
          <span className="small muted">{hereCount} files here</span>
        </div>
        {folders.length === 0 && <p className="muted small" style={{ margin: 0 }}>No folders yet. Add your notes folder{isApp ? ', and the folder X Beam saves into' : ''}.</p>}
        {folders.map((f) => (
          <div key={f.id} className="folder-row">
            <Icon name="folder" />
            <span style={{ flex: 1 }}>
              <strong>{f.name}</strong>
              {f.kind === 'session' && <span className="small muted"> · this visit only</span>}
              {f.needsPermission && <span className="small muted"> · needs your OK again</span>}
            </span>
            {f.needsPermission && <button className="btn small primary" onClick={() => allow(f)}>Allow</button>}
            <button className="btn small" onClick={() => forget(f)}>Remove</button>
          </div>
        ))}
        <div className="row">
          {(isApp || canRememberFolders()) && (
            <button className="btn primary" onClick={add}>
              <Icon name="plus" size={16} /> Add a folder
            </button>
          )}
          {!isApp && !canRememberFolders() && (
            <label className="btn primary">
              <Icon name="plus" size={16} /> Pick a folder
              <input type="file" hidden multiple {...({ webkitdirectory: '' } as Record<string, string>)} onChange={(e) => onSessionPick(e.target.files)} />
            </label>
          )}
          <button className="btn" onClick={() => lib.rescan()} disabled={!!lib.scanning || !folders.length}>
            <Icon name="refresh" size={16} /> Look again
          </button>
        </div>
        {!isApp && !canRememberFolders() && <p className="small muted" style={{ margin: 0 }}>This browser can't remember folders. Use Chrome or Edge so Tayad finds your notes every time.</p>}
        {isApp && <p className="small muted" style={{ margin: 0 }}>Sorting keeps going in the background, even with Tayad closed, and Tayad checks these folders for new files every 15 minutes. Tip: add the folder X Beam saves into, so books you send from the laptop show up by themselves.</p>}
        {!isApp && <p className="small muted" style={{ margin: 0 }}>While Tayad is open it checks these folders for new files every 3 minutes.</p>}
        {lib.lastScan?.error && <p className="small" style={{ margin: 0 }}>Last run stopped: {lib.lastScan.error}</p>}
        {lib.lastScan && (
          <p className="small muted" style={{ margin: 0 }}>
            Last look: {lib.lastScan.found} different files in {lib.lastScan.folders} folder{lib.lastScan.folders === 1 ? '' : 's'}
            {lib.lastScan.added ? `, ${lib.lastScan.added} new` : ''}
            {lib.lastScan.resorted ? `, ${lib.lastScan.resorted} moved to a better shelf` : ''}. Copies of the same file count once.
          </p>
        )}
      </section>

      <h2>Your devices</h2>
      <div className="stack">
        {lib.devices.map((d) => {
          const n = new Set(lib.copies.filter((c) => c.device_id === d.id).map((c) => c.file_id)).size;
          const bytes = lib.files.filter((f) => lib.copies.some((c) => c.device_id === d.id && c.file_id === f.id)).reduce((s, f) => s + f.size, 0);
          return (
            <div key={d.id} className="folder-row card">
              <Icon name={d.platform === 'android' ? 'phone' : 'laptop'} />
              <span style={{ flex: 1 }}>
                <strong>{d.name}</strong>
                {d.id === lib.deviceId && <span className="small muted"> · this one</span>}
              </span>
              <span className="small muted">{n} files · {sizeText(bytes)}</span>
            </div>
          );
        })}
      </div>

      {notHere.length > 0 && (
        <>
          <h2>Not on this {isApp ? 'phone' : 'computer'} ({notHere.length})</h2>
          <p className="small muted">These are on your other device. Send the ones you need with X Beam into a folder above.</p>
          <FileList files={notHere.sort((a, b) => a.title.localeCompare(b.title))} showUnit />
        </>
      )}
    </>
  );
}
