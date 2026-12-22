import { useEffect, useState } from 'react';
import { useLibrary } from '../library';
import { addFolder, forgetFolder, listFolders, type Folder } from '../lib/files';
import { addSessionFolder, allowWebFolder, canRememberFolders } from '../lib/files/web';
import { isApp } from '../lib/native';
import { AddFiles } from '../components/AddFiles';
import { TayadFiles } from '../lib/files/android';
import { FileList, sizeText } from '../components/Files';
import { ErrorNote, Head, Icon, plural } from '../components/ui';
import { ScanLine } from './HomePage';

export function FoldersPage() {
  const lib = useLibrary();
  const [folders, setFolders] = useState<(Folder & { needsPermission: boolean })[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [added, setAdded] = useState<string[]>([]);
  const refresh = () => listFolders().then(setFolders).catch(setError);
  useEffect(() => {
    refresh();
  }, [lib.lastScan]);

  const add = async () => {
    setError(null);
    try {
      await addFolder();
      await refresh();
      await lib.rescan(true);
    } catch (e) {
      if (!(e instanceof Error && /abort|cancel/i.test(e.message + e.name))) setError(e);
    }
  };
  const allow = async (f: Folder) => {
    if (await allowWebFolder(f.id)) {
      await refresh();
      await lib.rescan(true);
    }
  };
  const forget = async (f: Folder) => {
    const ask = f.kind === 'file' ? `Stop using “${f.name}”? The file itself isn't touched.` : `Stop watching “${f.name}”? Your files aren't touched; Tayad just stops looking there.`;
    if (!confirm(ask)) return;
    await forgetFolder(f);
    await refresh();
    await lib.rescan(true);
  };
  const wholeStorage = async () => {
    setError(null);
    try {
      const { on } = await TayadFiles.openStorage();
      if (!on) return setError('Tayad can\'t read your phone storage yet. Tap the button again and turn on “Allow access to manage all files”.');
      await refresh();
      await lib.rescan(true);
    } catch (e) {
      setError(e);
    }
  };
  const onSessionPick = async (files: FileList | null) => {
    if (!files?.length) return;
    addSessionFolder(files);
    await refresh();
    await lib.rescan(true);
  };

  const places = folders.filter((f) => f.kind !== 'file');
  const single = folders.filter((f) => f.kind === 'file');
  const justAdded = added.flatMap((id) => lib.byId.get(id) ?? []);
  const notHere = lib.files.filter((f) => f.section !== 'skip' && !lib.here(f));
  const hereCount = lib.files.filter((f) => lib.here(f)).length;
  const thisName = lib.devices.find((d) => d.id === lib.deviceId)?.name ?? (isApp ? 'Phone' : 'This computer');

  return (
    <div className="page">
      <Head title="Folders" sub="Tayad only reads these. Your files are never changed, moved or uploaded." />
      <ErrorNote error={error} />
      <ScanLine />
      <section className="stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>{thisName}</h2>
          <span className="small muted">{hereCount} files here</span>
        </div>
        {places.length === 0 && <p className="muted small">No folders yet. Add your notes folder{isApp ? ', and the folder X Beam saves into' : ''}.</p>}
        {places.map((f) => (
          <div key={f.id} className="folder-row">
            <Icon name={f.kind === 'storage' ? 'phone' : 'folder'} />
            <span style={{ flex: 1 }}>
              <strong>{f.name}</strong>
              {f.kind === 'session' && <span className="small muted"> this visit only</span>}
              {f.needsPermission && <span className="small muted"> needs your OK again</span>}
            </span>
            {f.needsPermission && <button className="btn small primary" onClick={() => allow(f)}>Allow</button>}
            <button className="btn small" onClick={() => forget(f)}>Remove</button>
          </div>
        ))}
        {single.length > 0 && (
          <details>
            <summary>Files you added <span className="muted">{single.length}</span></summary>
            {single.map((f) => (
              <div key={f.id} className="folder-row">
                <Icon name="notes" />
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{f.name}</span>
                <button className="btn small" onClick={() => forget(f)}>Remove</button>
              </div>
            ))}
          </details>
        )}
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
          <AddFiles onAdded={(ids) => (setAdded(ids), void refresh())} />
          <button className="btn" onClick={() => lib.rescan()} disabled={!!lib.scanning || !folders.length}>
            <Icon name="refresh" size={16} /> Look again
          </button>
        </div>
        {justAdded.length > 0 && (
          <div>
            <h2>Just added</h2>
            <FileList files={justAdded} showUnit />
          </div>
        )}
        {isApp && !places.some((f) => f.kind === 'storage') && (
          <button className="line-link as-button" onClick={wholeStorage}>
            <Icon name="phone" />
            <span>
              <strong>Read all phone storage</strong>
              <span className="file-facts">Finds every PDF, Word and PowerPoint file, including Downloads and WhatsApp. Android will ask you to allow access to all files. Personal documents turn up too, and their names are saved in your Tayad account like your notes; you can remove them in To sort.</span>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        )}
        {!isApp && !canRememberFolders() && <p className="small muted">This browser can't remember folders. Use Chrome or Edge so Tayad finds your notes every time.</p>}
        {isApp && <p className="small muted">Sorting keeps going in the background, even with Tayad closed, and Tayad checks these folders for new files every 15 minutes. Tip: add the folder X Beam saves into, so books you send from the laptop show up by themselves.</p>}
        {!isApp && <p className="small muted">While Tayad is open it checks these folders for new files every 3 minutes.</p>}
        {lib.lastScan?.error && <p className="small">Last run stopped: {lib.lastScan.error}</p>}
        {lib.lastScan && (
          <p className="small muted">
            Last look: {lib.lastScan.found} different files in {plural(lib.lastScan.folders, 'place')}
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
            <div key={d.id} className="folder-row">
              <Icon name={d.platform === 'android' ? 'phone' : 'laptop'} />
              <span style={{ flex: 1 }}>
                <strong>{d.name}</strong>
                {d.id === lib.deviceId && <span className="small muted"> this one</span>}
              </span>
              <span className="small muted">{n} files, {sizeText(bytes)}</span>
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
    </div>
  );
}
