import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLibrary } from '../library';
import { forgetProgress, refile, setStatus, type LibFile } from '../lib/library';
import { haptic } from '../lib/haptic';
import { share, whereText } from '../lib/pick';
import { CLINICAL_KINDS, rotationOf, unitById, unitLabel, type Section } from '../lib/units';
import { CoverArt } from './CoverArt';
import { toast, toastError } from './Toast';
import { Bar, Icon, SECTIONS, Sheet, UnitSelect } from './ui';
import { loadThumb } from './viewer/thumbs';

export const sizeText = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(b > 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
export const rotOf = (f: Pick<LibFile, 'unit'>) => rotationOf(f.unit)?.id ?? 'none';

/** The page you stopped on, once you've opened the file here; before that, a blank sheet in the rotation's colour. */
export function Sheetlet({ f }: { f: LibFile }) {
  const opened = useLibrary().progress.has(f.id);
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let alive = true;
    if (opened && f.ext === 'pdf') void loadThumb(f.id).then((t) => alive && setSrc(t));
    return () => {
      alive = false;
    };
  }, [f.id, f.ext, opened]);
  return <span className={`sheetlet rot-${rotOf(f)}`}>{src ? <img src={src} alt="" /> : <span>{f.ext.slice(0, 4)}</span>}</span>;
}

function useHold(onHold: () => void) {
  const t = useRef(0);
  const held = useRef(false);
  const stop = () => window.clearTimeout(t.current);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      held.current = false;
      if (e.pointerType === 'mouse') return;
      t.current = window.setTimeout(() => ((held.current = true), haptic.press(), onHold()), 450);
    },
    onPointerUp: stop,
    onPointerMove: (e: React.PointerEvent) => Math.abs(e.movementY) + Math.abs(e.movementX) > 6 && stop(),
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => (e.preventDefault(), !held.current && onHold()),
    onClickCapture: (e: React.MouseEvent) => held.current && (e.preventDefault(), e.stopPropagation(), (held.current = false)),
  };
}

export function FileRow({ f, showUnit, note, actions }: { f: LibFile; showUnit?: boolean; note?: React.ReactNode; actions?: React.ReactNode }) {
  const lib = useLibrary();
  const p = lib.progress.get(f.id);
  const here = lib.here(f);
  const [menu, setMenu] = useState(false);
  const hold = useHold(() => setMenu(true));
  const facts = [
    showUnit ? unitLabel(f.unit) : null,
    p ? whereText(f, p) : f.pages ? `${f.pages} ${f.ext === 'pptx' ? 'slides' : 'pages'}` : sizeText(f.size),
    here ? null : lib.elsewhere(f).length ? `on ${lib.elsewhere(f).join(', ')}` : 'not on this device',
  ].filter(Boolean);
  return (
    <div className={`file-row ${here ? '' : 'away'}`}>
      <Link to={`/read/${f.id}`} className="file-main" {...hold}>
        <Sheetlet f={f} />
        <span className="file-text">
          <strong>{f.title}</strong>
          <span className="file-facts">{note ?? facts.join(', ')}</span>
          {p && p.status !== 'done' && p.total ? <Bar value={share(p)} rot={rotOf(f)} /> : null}
        </span>
        {p?.status === 'done' && (
          <span className={`file-done rot-${rotOf(f)}`} title="Finished">
            <Icon name="done" filled size={20} />
          </span>
        )}
      </Link>
      {actions ?? (
        <button className="icon-btn" aria-label={`Move, line up or remove ${f.title}`} onClick={() => setMenu(true)}>
          <Icon name="more" size={26} />
        </button>
      )}
      {menu && <FileMenu f={f} onClose={() => setMenu(false)} />}
    </div>
  );
}

/** Everything you can do with one file. */
export function FileMenu({ f, onClose, inReader }: { f: LibFile; onClose: () => void; inReader?: boolean }) {
  const lib = useLibrary();
  const nav = useNavigate();
  const [moving, setMoving] = useState(false);
  const p = lib.progress.get(f.id);
  const listed = lib.readNext.includes(f.id);
  if (moving) return <MoveDialog f={f} onClose={onClose} />;
  const act = (fn: () => unknown) => async () => {
    onClose();
    try {
      await fn();
    } catch (e) {
      toastError(e);
    }
  };
  const mark = async (status: 'done' | 'reading') => {
    await setStatus(f.id, status);
    lib.patchProgress(f.id, { status });
  };
  return (
    <Sheet onClose={onClose}>
      <div className="menu-file">
        <Sheetlet f={f} />
        <span className="file-text">
          <strong>{f.title}</strong>
          <span className="file-facts">{unitLabel(f.unit)}</span>
        </span>
      </div>
      <div className="menu">
        {!inReader && (
          <button onClick={() => (onClose(), nav(`/read/${f.id}`))}>
            <Icon name="play" /> {p && p.status !== 'done' ? 'Continue reading' : 'Open'}
          </button>
        )}
        <button onClick={() => setMoving(true)}>
          <Icon name="move" /> Move to another unit
        </button>
        <button onClick={act(() => (lib.toggleReadNext(f.id), toast(listed ? 'Taken off Read next' : 'Added to Read next', { undo: () => lib.toggleReadNext(f.id) })))}>
          <Icon name={listed ? 'unnext' : 'next'} /> {listed ? 'Take off Read next' : 'Add to Read next'}
        </button>
        {(p?.status === 'done' ? (
            <button onClick={act(async () => (await mark('reading'), toast('Marked as still reading')))}>
              <Icon name="undo" /> Still reading this
            </button>
          ) : (
            <button onClick={act(async () => (await mark('done'), toast('Marked as finished', { undo: () => (p ? mark('reading') : forgetProgress(f.id).then(lib.reload)) })))}>
              <Icon name="done" /> Mark as finished
            </button>
          ))}
        <button className="bad" onClick={act(async () => (await lib.remove(f.id), inReader && nav(-1), toast('Removed from Tayad. The file is still on your device.', { undo: () => lib.undo([f]) })))}>
          <Icon name="trash" /> Remove from Tayad
        </button>
      </div>
    </Sheet>
  );
}

export function FileList({ files, empty, showUnit }: { files: LibFile[]; empty?: string; showUnit?: boolean }) {
  if (!files.length) return empty ? <p className="muted">{empty}</p> : null;
  return (
    <div className="file-list">
      {files.map((f) => (
        <FileRow key={f.id} f={f} showUnit={showUnit} />
      ))}
    </div>
  );
}

export function MoveDialog({ f, onClose }: { f: LibFile; onClose: () => void }) {
  const lib = useLibrary();
  const [section, setSection] = useState<Section>(f.section);
  const [unit, setUnit] = useState<string | null>(f.unit);
  const [clinical, setClinical] = useState<string | null>(f.clinical ?? 'history');
  const [kind, setKind] = useState(f.kind);
  const [title, setTitle] = useState(f.title);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [also, setAlso] = useState<{ files: LibFile[]; folder: string; patch: Partial<LibFile> } | null>(null);

  /** Other files from the same folder that Tayad put in the same (wrong) place, and you haven't filed. */
  const sameFolderMates = (): { files: LibFile[]; folder: string } => {
    const parent = (p: string) => p.split('/').slice(0, -1).join('/');
    const folders = new Set(lib.copies.filter((c) => c.file_id === f.id).map((c) => parent(c.path)));
    const ids = new Set(lib.copies.filter((c) => c.file_id !== f.id && folders.has(parent(c.path))).map((c) => c.file_id));
    const files = lib.files.filter((x) => ids.has(x.id) && !x.user_filed && x.section === f.section && x.unit === f.unit);
    const folder = [...folders][0] ?? '';
    return { files, folder: folder.split('/').slice(-2).join(' / ') };
  };

  const moveAlso = async () => {
    if (!also) return;
    setBusy(true);
    try {
      const before = [f, ...also.files];
      for (const x of also.files) {
        const patch = { section: also.patch.section!, unit: also.patch.unit ?? null, clinical: also.patch.clinical ?? null, kind: x.kind === 'paper' && also.patch.section !== 'past_papers' ? ('lecture' as const) : also.patch.section === 'past_papers' ? ('paper' as const) : x.kind };
        await refile(x.id, patch);
        lib.patchFile(x.id, { ...patch, user_filed: true, confidence: 1 });
      }
      finish(before);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    const patch = {
      section,
      unit: section === 'skip' ? null : unit,
      clinical: (section === 'clinicals' ? clinical : null) as LibFile['clinical'],
      kind: section === 'past_papers' ? ('paper' as const) : kind === 'paper' ? ('lecture' as const) : kind,
      title: title.trim() || f.title,
    };
    try {
      const mates = patch.section !== f.section || patch.unit !== f.unit ? sameFolderMates() : { files: [], folder: '' };
      await refile(f.id, patch);
      if (mates.files.length) {
        // Keep this file on screen until the question is answered, so the dialog stays open.
        setAlso({ ...mates, patch });
        setBusy(false);
      } else {
        lib.patchFile(f.id, { ...patch, user_filed: true, confidence: 1 });
        said(patch, [f]);
        onClose();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const placeName = (p: Partial<LibFile>) => (p.section === 'skip' ? 'Not notes' : p.unit ? unitById(p.unit)?.name ?? unitLabel(p.unit) : SECTIONS.find((s) => s.id === p.section)?.name ?? '');
  const said = (p: Partial<LibFile>, before: LibFile[]) =>
    p.section !== f.section || p.unit !== f.unit || p.clinical !== f.clinical
      ? toast(`${before.length === 1 ? 'Moved' : `${before.length} files moved`} to ${placeName(p)}`, { undo: () => lib.undo(before) })
      : toast('Saved');
  const finish = (before: LibFile[] = [f]) => {
    if (also) {
      lib.patchFile(f.id, { ...also.patch, user_filed: true, confidence: 1 });
      said(also.patch, before);
    }
    onClose();
  };

  if (also) {
    const one = also.files.length === 1;
    return (
      <Sheet onClose={() => finish()} title={`Move ${one ? 'one more file' : `${also.files.length} more files`} too?`}>
          <p>
            {one ? 'Another file' : 'These'} from <strong>{also.folder}</strong> {one ? 'was' : 'were'} put in the same place as this one. {one ? 'It' : 'They'} probably {one ? 'belongs' : 'belong'} in {placeName(also.patch)}.
          </p>
          <div className="also-list">
            {also.files.slice(0, 8).map((x) => (
              <span key={x.id} className="small muted">{x.title}</span>
            ))}
            {also.files.length > 8 && <span className="small muted">and {also.files.length - 8} more</span>}
          </div>
          {err && <div className="notice error">{err}</div>}
          <button className="btn primary block" disabled={busy} onClick={moveAlso}>
            {busy ? 'Moving…' : `Move ${also.files.length === 1 ? 'it' : `all ${also.files.length}`}`}
          </button>
          <button className="btn block" disabled={busy} onClick={() => finish()}>
            Just this one
          </button>
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose} title="Move file">
        <p className="muted small">{f.file_name}</p>
        <label className="field">
          Name in Tayad
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="field">
          Shelf
          <div className="chips">
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" className={section === s.id ? 'on' : ''} onClick={() => setSection(s.id)}>
                {s.name}
              </button>
            ))}
          </div>
        </label>
        {section !== 'skip' && (
          <label className="field">
            Rotation and unit
            <UnitSelect value={unit} onChange={setUnit} allowNone={section !== 'notes'} />
          </label>
        )}
        {section === 'clinicals' && (
          <label className="field">
            Kind of clinicals
            <select value={clinical ?? ''} onChange={(e) => setClinical(e.target.value)}>
              {CLINICAL_KINDS.map((k) => (
                <option key={k.id} value={k.id}>{k.name}</option>
              ))}
            </select>
          </label>
        )}
        {section === 'notes' && (
          <label className="field">
            Type
            <div className="chips">
              {(['lecture', 'textbook'] as const).map((k) => (
                <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
                  {k === 'lecture' ? 'Lecture notes' : 'Textbook'}
                </button>
              ))}
            </div>
          </label>
        )}
        {err && <div className="notice error">{err}</div>}
        <button className="btn primary block" disabled={busy || (section === 'notes' && !unit)} onClick={save}>
          {busy ? 'Moving…' : 'Move here'}
        </button>
        <p className="muted small">Tayad remembers this and won't move it again. The file itself stays in its folder.</p>
    </Sheet>
  );
}

/** An edge-to-edge row you swipe through. */
export function Lane({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="lane">
      <div className="lane-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="lane-row">{children}</div>
    </section>
  );
}

/** A file as an Apple TV card: its rotation's picture, and how far you are. */
export function TvCard({ f, line }: { f: LibFile; line?: string }) {
  const lib = useLibrary();
  const p = lib.progress.get(f.id);
  const [menu, setMenu] = useState(false);
  const hold = useHold(() => setMenu(true));
  return (
    <>
      <Link to={`/read/${f.id}`} className={`tv-card rot-${rotOf(f)}`} {...hold}>
        <span className="tv-art">
          <CoverArt unit={f.unit} />
          {p && (
            <span className="tv-progress">
              <span style={{ width: `${Math.max(3, share(p) * 100)}%` }} />
            </span>
          )}
        </span>
        <strong>{f.title}</strong>
        <span className="file-facts">{line ?? (whereText(f, p) || unitById(f.unit ?? '')?.name || unitLabel(f.unit))}</span>
      </Link>
      {menu && <FileMenu f={f} onClose={() => setMenu(false)} />}
    </>
  );
}
