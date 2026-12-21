import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLibrary } from '../library';
import { refile, type LibFile } from '../lib/library';
import { CLINICAL_KINDS, rotationOf, unitLabel, type Section } from '../lib/units';
import { CoverArt } from './CoverArt';
import { Bar, Icon, SECTIONS, UnitSelect } from './ui';

export const sizeText = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(b > 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const KIND_LABEL: Record<string, string> = { lecture: 'Lecture', textbook: 'Textbook', paper: 'Past paper', guide: 'Guideline', image: 'Image', other: 'File' };

export function FileRow({ f, showUnit }: { f: LibFile; showUnit?: boolean }) {
  const lib = useLibrary();
  const p = lib.progress.get(f.id);
  const here = lib.here(f);
  const away = here ? [] : lib.elsewhere(f);
  const [moving, setMoving] = useState(false);
  const pct = p?.status === 'done' ? 1 : p?.total ? p.position / p.total : 0;
  return (
    <div className={`file-row ${here ? '' : 'away'}`}>
      <Link to={`/read/${f.id}`} className="file-main">
        <span className={`ext ext-${f.ext}`}>{f.ext.toUpperCase().slice(0, 4)}</span>
        <span className="file-text">
          <strong>{f.title}</strong>
          <span className="muted small">
            {[f.section === 'clinicals' ? CLINICAL_KINDS.find((k) => k.id === f.clinical)?.name ?? 'Clinicals' : f.section === 'past_papers' ? 'Past paper' : KIND_LABEL[f.kind], showUnit ? unitLabel(f.unit) : null, f.pages ? `${f.pages} pages` : null, sizeText(f.size)].filter(Boolean).join(' · ')}
            {!here && <> · <span className="away-tag">{away.length ? `On ${away.join(', ')}` : 'Not on this device'}</span></>}
          </span>
          {p && (
            <span className="row-progress">
              <Bar value={pct} />
              <span className="small muted">{p.status === 'done' ? 'Done ✓' : p.total ? `${Math.round(pct * 100)}%` : 'Started'}</span>
            </span>
          )}
        </span>
      </Link>
      <button className="btn small move-btn" title="Move to another unit or shelf" onClick={() => setMoving(true)}>
        Move
      </button>
      {moving && <MoveDialog f={f} onClose={() => setMoving(false)} />}
    </div>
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
      for (const x of also.files) {
        const patch = { section: also.patch.section!, unit: also.patch.unit ?? null, clinical: also.patch.clinical ?? null, kind: x.kind === 'paper' && also.patch.section !== 'past_papers' ? ('lecture' as const) : also.patch.section === 'past_papers' ? ('paper' as const) : x.kind };
        await refile(x.id, patch);
        lib.patchFile(x.id, { ...patch, user_filed: true, confidence: 1 });
      }
      finish();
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
        onClose();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const finish = () => {
    if (also) lib.patchFile(f.id, { ...also.patch, user_filed: true, confidence: 1 });
    onClose();
  };

  if (also) {
    const where = also.patch.section === 'skip' ? 'Not notes' : also.patch.unit ? unitLabel(also.patch.unit) : SECTIONS.find((s) => s.id === also.patch.section)?.name;
    return (
      <div className="sheet-backdrop" onClick={finish}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <strong>Moved ✓</strong>
          <p style={{ margin: 0 }}>
            {also.files.length} other file{also.files.length === 1 ? '' : 's'} from the same folder ({also.folder}) {also.files.length === 1 ? 'was' : 'were'} put in the same place. Move {also.files.length === 1 ? 'it' : 'them'} to <strong>{where}</strong> too?
          </p>
          <div className="also-list">
            {also.files.slice(0, 8).map((x) => (
              <span key={x.id} className="small muted">• {x.title}</span>
            ))}
            {also.files.length > 8 && <span className="small muted">and {also.files.length - 8} more</span>}
          </div>
          {err && <div className="notice error">{err}</div>}
          <button className="btn primary block" disabled={busy} onClick={moveAlso}>
            {busy ? 'Moving…' : `Move ${also.files.length === 1 ? 'it' : `all ${also.files.length}`}`}
          </button>
          <button className="btn block" disabled={busy} onClick={finish}>
            Just this one
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>Move file</strong>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <p className="muted small" style={{ margin: 0 }}>{f.file_name}</p>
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
          {busy ? 'Saving…' : 'Save'}
        </button>
        <p className="muted small" style={{ margin: 0 }}>Tayad remembers this and won't move it again. Your actual file stays where it is.</p>
      </div>
    </div>
  );
}

/** Apple TV–style row of what you were reading, with where you stopped. */
export function ContinueRow() {
  const lib = useLibrary();
  const recent = [...lib.progress.values()]
    .filter((p) => p.status !== 'done' && lib.byId.has(p.file_id) && lib.byId.get(p.file_id)!.section !== 'skip')
    .sort((a, b) => b.last_opened_at.localeCompare(a.last_opened_at))
    .slice(0, 12);
  if (!recent.length) return null;
  return (
    <section>
      <h2>Continue reading</h2>
      <div className="shelf-row">
        {recent.map((p) => (
          <ContinueCard key={p.file_id} f={lib.byId.get(p.file_id)!} position={p.position} total={p.total} />
        ))}
      </div>
    </section>
  );
}

function ContinueCard({ f, position, total }: { f: LibFile; position: number; total: number | null }) {
  const lib = useLibrary();
  const rot = rotationOf(f.unit);
  const here = lib.here(f);
  const where = !total ? 'Opened' : f.ext === 'docx' ? `${position}% read` : `${f.ext === 'pptx' ? 'Slide' : 'Page'} ${position} of ${total}`;
  return (
    <Link to={`/read/${f.id}`} className={`tv-card rot-${rot?.id ?? 'none'}`}>
      <div className="tv-art">
        <CoverArt file={f} />
        <span className="tv-overlay">
          <span className="tv-play">
            <Icon name="play" size={16} />
          </span>
          <span className="tv-progress">
            <span style={{ width: `${total ? Math.max(3, (position / total) * 100) : 3}%` }} />
          </span>
        </span>
      </div>
      <div className="tv-meta">
        <strong>{f.title}</strong>
        <span className="muted small">
          {rot ? `${rot.short ?? rot.name} · ` : ''}
          {where}
          {!here && ' · on another device'}
        </span>
      </div>
    </Link>
  );
}
