import { isApp } from '../lib/native';
import { useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../context';
import { importOne, itemsFromFiles, type ImportItem } from '../lib/importer';
import { ROTATIONS, type Rotation } from '../lib/types';
import { Bar, Head } from '../components/ui';

const LABEL: Record<ImportItem['status'], string> = {
  queued: 'Waiting',
  reading: 'Reading',
  saving: 'Saving',
  done: 'Done',
  skipped: 'Skipped',
  needs_ocr: 'Needs AI',
  error: 'Error',
};

export function ImportPage() {
  const { topics } = useData();
  const [items, setItems] = useState<ImportItem[]>([]);
  const [running, setRunning] = useState(false);
  const [defaultRotation, setDefaultRotation] = useState<Rotation | ''>('');
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  const add = (files: FileList | File[] | null) => {
    if (!files) return;
    const next = itemsFromFiles(files);
    setItems((cur) => [...cur, ...next.filter((n) => !cur.some((c) => c.key === n.key))]);
  };
  const patch = (key: string, p: Partial<ImportItem>) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const run = async () => {
    setRunning(true);
    for (const item of items.filter((i) => i.status === 'queued' || i.status === 'error')) {
      try {
        await importOne(item, { topics, defaultRotation: defaultRotation || null, onUpdate: (p) => patch(item.key, p) });
      } catch (e) {
        patch(item.key, { status: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    }
    setRunning(false);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    add(e.dataTransfer.files);
  };

  const done = items.filter((i) => ['done', 'skipped', 'needs_ocr', 'error'].includes(i.status)).length;
  const counts = (s: ImportItem['status']) => items.filter((i) => i.status === s).length;

  return (
    <>
      <Head
        eyebrow="Import"
        title="Add your notes"
        sub={`PDFs, Word (.docx), PowerPoint (.pptx), text and photos. ${isApp ? 'Pick as many files as you like at once.' : 'Pick files or a whole folder.'} Reading happens on this device, for free.`}
      />
      <div
        className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <p style={{ marginTop: 0 }}><strong>Drop files here</strong> or</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn primary" onClick={() => fileRef.current?.click()}>Choose files</button>
          {!isApp && <button className="btn" onClick={() => folderRef.current?.click()}>Choose a folder</button>}
        </div>
        <input ref={fileRef} type="file" multiple hidden accept=".pdf,.docx,.pptx,.txt,.md,image/*" onChange={(e) => (add(e.target.files), (e.target.value = ''))} />
        <input
          ref={folderRef}
          type="file"
          hidden
          multiple
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={(e) => (add(e.target.files), (e.target.value = ''))}
        />
        <p className="muted small" style={{ marginBottom: 0 }}>
          {isApp
            ? 'Tip: in the file picker, long-press one file then tap others to pick several. Adding a whole folder works from a laptop.'
            : 'Tip: folders named like “Paeds”, “RH”, “IMed” or “Surgery OSCE” are filed automatically.'}
        </p>
      </div>

      {items.length > 0 && (
        <>
          <div className="card grid cols-2" style={{ marginTop: 18 }}>
            <label className="field">
              If the rotation can't be worked out, use
              <select value={defaultRotation} onChange={(e) => setDefaultRotation(e.target.value as Rotation | '')}>
                <option value="">Leave unsorted</option>
                {ROTATIONS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
            <div className="stack" style={{ justifyContent: 'flex-end' }}>
              <button className="btn primary block" disabled={running} onClick={run}>
                {running ? `Importing ${done + 1} of ${items.length}…` : `Import ${items.filter((i) => i.status === 'queued' || i.status === 'error').length} files`}
              </button>
            </div>
          </div>
          <p className="muted small">
            {counts('done')} imported · {counts('skipped')} already there · {counts('needs_ocr')} need AI · {counts('error')} errors. Keep this tab open while importing.
          </p>
          <div className="stack">
            {items.map((i) => (
              <div key={i.key} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.path}</span>
                  <span className={`chip ${i.status === 'done' ? 'on' : ''}`}>
                    {LABEL[i.status]}
                    {i.sections ? ` · ${i.sections}` : ''}
                  </span>
                </div>
                {(i.status === 'reading' || i.status === 'saving') && <Bar value={i.progress ?? 0} />}
                {i.message && <span className="muted small">{i.message}</span>}
                {i.docId && (i.status === 'done' || i.status === 'skipped' || i.status === 'needs_ocr') && (
                  <Link to={`/doc/${i.docId}`} className="small">Open →</Link>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
