import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useLibrary } from '../library';
import { looksUnrelated, refile, REMOVED, type LibFile } from '../lib/library';
import { CLINICAL_KINDS, ROTATIONS, rotationOf, unitById, unitLabel } from '../lib/units';
import { AddFiles } from '../components/AddFiles';
import { CoverArt } from '../components/CoverArt';
import { FileList, FileRow, MoveDialog, Sheetlet } from '../components/Files';
import { RotationPoster } from '../components/RotationPoster';
import { toast, toastError } from '../components/Toast';
import { Go, Head, Icon, plural } from '../components/ui';
import { reading } from '../lib/pick';
import { ScanLine } from './HomePage';

const byTitle = (a: LibFile, b: LibFile) => a.title.localeCompare(b.title, undefined, { numeric: true });
const inRot = (f: LibFile, rot: string) => f.unit === rot || f.unit?.startsWith(rot + '.');

function useShelf(section: LibFile['section']) {
  const lib = useLibrary();
  return lib.files.filter((f) => f.section === section);
}

export function NotesPage() {
  const lib = useLibrary();
  const notes = useShelf('notes');
  return (
    <div className="page">
      <Head title="Notes" sub={plural(notes.length, 'file')} right={<AddFiles />} />
      <div className="posters">
        {ROTATIONS.map((r) => (
          <RotationPoster key={r.id} id={r.id} />
        ))}
      </div>
      {lib.toSort.length > 0 && (
        <Link to="/sort" className="line-link">
          <Icon name="sort" />
          <span>
            <strong>{plural(lib.toSort.length, 'file')} without a unit</strong>
          </span>
          <Icon name="chevron" size={18} />
        </Link>
      )}
    </div>
  );
}

export function UnitPage() {
  const { id = '' } = useParams();
  const lib = useLibrary();
  const rot = rotationOf(id);
  const unit = unitById(id);
  if (!rot || !unit) return <div className="page"><p className="muted">There's no unit called that.</p></div>;
  const isRotation = rot.id === id;
  const all = lib.files.filter((f) => f.section !== 'skip');
  const notes = all.filter((f) => f.section === 'notes' && f.unit === id);
  const lectures = notes.filter((f) => f.kind !== 'textbook').sort(byTitle);
  const books = notes.filter((f) => f.kind === 'textbook').sort(byTitle);
  const inside = (f: LibFile) => (isRotation ? inRot(f, id) : f.unit === id);
  const clin = all.filter((f) => f.section === 'clinicals' && inside(f)).sort(byTitle);
  const papers = all.filter((f) => f.section === 'past_papers' && inside(f)).sort(byTitle);
  const notesInside = all.filter((f) => f.section === 'notes' && inside(f));
  const done = notesInside.filter((f) => lib.progress.get(f.id)?.status === 'done').length;
  const units = isRotation ? rot.units.map((u) => ({ ...u, files: notesInside.filter((f) => f.unit === u.id) })) : [];
  const filled = units.filter((u) => u.files.length);
  const empty = units.filter((u) => !u.files.length);
  const single = !units.length;
  return (
    <>
      <header className={`band rot-${rot.id} ${isRotation ? '' : 'slim'}`}>
        <div className="band-in">
          <div className="band-copy">
            {!isRotation && <Link to={`/unit/${rot.id}`}><Icon name="back" size={16} /> {rot.name}</Link>}
            <h1>{unit.name}</h1>
            <p>{notesInside.length ? `${plural(notesInside.length, 'file')}${done ? `, ${done} finished` : ''}` : 'No notes yet'}</p>
          </div>
          <span className="band-art"><CoverArt unit={rot.id} bare /></span>
        </div>
      </header>
      <div className="page under-band">
        <div className="row" style={{ margin: '10px 0' }}><AddFiles unit={id} onAdded={() => {}} /></div>
        {filled.length > 0 && (
          <div className="unit-list">
            {filled.map((u) => {
              const read = u.files.filter((f) => lib.progress.get(f.id)?.status === 'done').length;
              return (
                <Go key={u.id} to={`/unit/${u.id}`}>
                  <strong>{u.name}</strong>
                  <span className="muted">{read ? `${read} of ${u.files.length}` : u.files.length}</span>
                  <Icon name="chevron" size={18} />
                </Go>
              );
            })}
          </div>
        )}
        {empty.length > 0 && <p className="muted small empties">Nothing yet in {empty.map((u) => u.name).join(', ')}.</p>}
        {lectures.length > 0 && <h2>{single ? 'Lecture notes' : `General ${rot.name.toLowerCase()}`}</h2>}
        <FileList files={lectures} />
        {books.length > 0 && <h2>Textbooks</h2>}
        <FileList files={books} />
        {clin.length > 0 && <h2>Clinicals</h2>}
        <FileList files={clin} showUnit={isRotation} />
        {papers.length > 0 && <h2>Past papers</h2>}
        <FileList files={papers} showUnit={isRotation} />
        {single && !lectures.length && !books.length && !clin.length && !papers.length && (
          <p className="muted">Files about {unit.name.toLowerCase()} will land here. If one is on the wrong shelf, press and hold it and choose Move.</p>
        )}
      </div>
    </>
  );
}

function RotationChips({ value, onChange, counts }: { value: string; onChange: (v: string) => void; counts: Record<string, number> }) {
  return (
    <div className="chips filter">
      <button className={value === 'all' ? 'on' : ''} onClick={() => onChange('all')}>All</button>
      {ROTATIONS.filter((r) => counts[r.id]).map((r) => (
        <button key={r.id} className={value === r.id ? 'on' : ''} onClick={() => onChange(r.id)}>
          {r.short ?? r.name} <span className="muted">{counts[r.id]}</span>
        </button>
      ))}
      {counts.none ? <button className={value === 'none' ? 'on' : ''} onClick={() => onChange('none')}>General <span className="muted">{counts.none}</span></button> : null}
    </div>
  );
}

function useRotationFilter(files: LibFile[]) {
  const [params, setParams] = useSearchParams();
  const rot = params.get('r') ?? 'all';
  const counts: Record<string, number> = {};
  for (const f of files) {
    const k = rotationOf(f.unit)?.id ?? 'none';
    counts[k] = (counts[k] ?? 0) + 1;
  }
  const shown = rot === 'all' ? files : files.filter((f) => (rotationOf(f.unit)?.id ?? 'none') === rot);
  return { rot, setRot: (r: string) => setParams(r === 'all' ? {} : { r }), counts, shown };
}

export function ClinicalsPage() {
  const files = useShelf('clinicals');
  const { rot, setRot, counts, shown } = useRotationFilter(files);
  return (
    <div className="page">
      <Head title="Clinicals" sub={plural(files.length, 'file')} />
      <RotationChips value={rot} onChange={setRot} counts={counts} />
      {CLINICAL_KINDS.map((k) => {
        const list = shown.filter((f) => (f.clinical ?? 'exam') === k.id).sort(byTitle);
        return list.length ? (
          <section key={k.id}>
            <h2>{k.name}</h2>
            <FileList files={list} showUnit />
          </section>
        ) : null;
      })}
      {!shown.length && <p className="muted">No clinicals material found yet. Files with “history taking”, “examination”, “clerking”, “protocol” or “OSCE” in the name land here.</p>}
    </div>
  );
}

export function PapersPage() {
  const files = useShelf('past_papers');
  const { rot, setRot, counts, shown } = useRotationFilter(files);
  const groups = [...ROTATIONS.map((r) => ({ id: r.id, name: r.name })), { id: 'none', name: 'General / mixed' }];
  return (
    <div className="page">
      <Head title="Past papers" sub={plural(files.length, 'paper')} />
      <RotationChips value={rot} onChange={setRot} counts={counts} />
      {groups.map((g) => {
        const list = shown.filter((f) => (rotationOf(f.unit)?.id ?? 'none') === g.id).sort(byTitle);
        return list.length ? (
          <section key={g.id}>
            <h2>{g.name}</h2>
            <FileList files={list} showUnit={g.id !== 'none'} />
          </section>
        ) : null;
      })}
      {!shown.length && <p className="muted">No past papers found yet. Files with “CAT”, “exam”, “MCQ” or “past paper” in the name, or in a “Past papers” folder, land here.</p>}
    </div>
  );
}

export function SortPage() {
  const lib = useLibrary();
  const [moving, setMoving] = useState<LibFile | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hidden = lib.files.filter((f) => f.section === 'skip' && f.reason !== REMOVED).sort(byTitle);
  const deeper = async () => {
    setBusy(true);
    setNote(null);
    try {
      const before = lib.toSort.length;
      const n = await lib.lookDeeper();
      setOpenRemove(true);
      setNote(n ? `Placed ${n} more file${n === 1 ? '' : 's'} after reading their first pages.` : before ? 'Read the first pages again: nothing new to go on. Place these yourself or remove them.' : 'Nothing to look at.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (f: LibFile) => {
    try {
      await lib.remove(f.id);
      toast('Removed from Tayad. The file is still on your device.', { undo: () => lib.undo([f]) });
    } catch (e) {
      toastError(e);
    }
  };
  /** Take Tayad's guess as right. */
  const accept = async (f: LibFile) => {
    const patch = { section: f.section, unit: f.unit, clinical: f.clinical, kind: f.kind };
    try {
      await refile(f.id, patch);
      lib.patchFile(f.id, { ...patch, user_filed: true, confidence: 1 });
      toast(`Put in ${unitById(f.unit ?? '')?.name ?? unitLabel(f.unit)}`, { undo: () => lib.undo([f]) });
    } catch (e) {
      toastError(e);
    }
  };
  const unrelated = looksUnrelated;
  const [tab, setTab] = useState<'place' | 'remove'>('place');
  const [openRemove, setOpenRemove] = useState(false);
  // After "Look deeper", show what it flagged straight away.
  useEffect(() => {
    if (openRemove && lib.toSort.some(looksUnrelated)) setTab('remove');
    if (openRemove) setOpenRemove(false);
  }, [openRemove, lib.toSort]);
  const flagged = lib.toSort.filter(unrelated).sort(byTitle);
  const toPlace = lib.toSort.filter((f) => !unrelated(f)).sort(byTitle);
  return (
    <div className="page">
      <Head title="To sort" sub={lib.toSort.length ? `${plural(lib.toSort.length, 'file')} Tayad couldn't place` : 'Every file has a place'} />
      {busy && lib.scanning?.phase === 'deep' && <ScanLine />}
      {note && <div className="notice">{note}</div>}
      <div className="tabs-row">
        <button className={tab === 'place' ? 'on' : ''} onClick={() => setTab('place')}>
          To place <span className="count">{toPlace.length}</span>
        </button>
        <button className={tab === 'remove' ? 'on' : ''} onClick={() => setTab('remove')}>
          Not notes? <span className="count">{flagged.length}</span>
        </button>
      </div>
      {tab === 'remove' ? (
        <RemoveTab files={flagged} onDeeper={deeper} busy={busy} />
      ) : (
      <>
      {toPlace.length > 0 && (
        <div className="deeper">
          <p>Tayad went by the file names. It can also read the first 3 pages of each one.</p>
          <button className="btn" onClick={deeper} disabled={busy || !!lib.scanning}>{busy ? 'Reading…' : 'Look deeper'}</button>
        </div>
      )}
      {toPlace.map((f) => (
        <article key={f.id} className="place">
          <Link to={`/read/${f.id}`} className="file-main">
            <Sheetlet f={f} />
            <span className="file-text">
              <strong>{f.title}</strong>
              <span className="file-facts">{f.unit ? `Looks like ${unitLabel(f.unit)}` : f.reason}</span>
            </span>
          </Link>
          <div className="place-actions">
            {f.unit && <button className="btn small primary" onClick={() => accept(f)}>Yes, {unitById(f.unit)?.name}</button>}
            <button className={`btn small ${f.unit ? '' : 'primary'}`} onClick={() => setMoving(f)}>{f.unit ? 'Somewhere else' : 'Choose a place'}</button>
            <button className="btn small ghost" onClick={() => remove(f)}>Remove</button>
          </div>
        </article>
      ))}
      {!toPlace.length && <p className="muted">Nothing to place.</p>}
      </>
      )}
      {moving && <MoveDialog f={moving} onClose={() => setMoving(null)} />}
      {hidden.length > 0 && (
        <details>
          <summary>Kept off your shelves <span className="muted">{hidden.length}</span></summary>
          <p className="muted small">Videos, screenshots and personal files.</p>
          {hidden.map((f) => (
            <FileRow key={f.id} f={f} note={f.reason} actions={<button className="btn small" onClick={() => setMoving(f)}>It's notes</button>} />
          ))}
        </details>
      )}
      {lib.removed.length > 0 && (
        <details>
          <summary>Removed by you <span className="muted">{lib.removed.length}</span></summary>
          <p className="muted small">Still on your device, just not shown in Tayad.</p>
          {[...lib.removed].sort(byTitle).map((f) => (
            <FileRow key={f.id} f={f} actions={<button className="btn small" onClick={() => lib.restore(f.id).catch(toastError)}>Put back</button>} />
          ))}
        </details>
      )}
    </div>
  );
}

/** Everything Look deeper flagged as probably not study notes, ticked, removed in one go. */
function RemoveTab({ files, onDeeper, busy }: { files: LibFile[]; onDeeper: () => void; busy: boolean }) {
  const lib = useLibrary();
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const chosen = files.filter((f) => !unticked.has(f.id));
  const toggle = (id: string) =>
    setUnticked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const removeChosen = async () => {
    if (!chosen.length) return;
    setRemoving(true);
    try {
      await lib.remove(chosen.map((f) => f.id));
      setDone(chosen.length);
      toast(`${plural(chosen.length, 'file')} removed from Tayad`, { undo: () => lib.undo(chosen) });
      setUnticked(new Set());
    } finally {
      setRemoving(false);
    }
  };
  if (!files.length)
    return (
      <div className="stack">
        <span>{done ? `Removed ${done} file${done === 1 ? '' : 's'}.` : 'Nothing flagged yet.'}</span>
        <span className="small muted">“Look deeper” reads the first 3 pages of every file in To sort. Files that match no unit, or have no readable text, show up here.</span>
        <button className="btn" onClick={onDeeper} disabled={busy}>
          <Icon name="refresh" size={16} /> {busy ? 'Reading…' : 'Look deeper'}
        </button>
      </div>
    );
  return (
    <>
      <div className="remove-bar">
        <span className="small">
          <strong>{chosen.length}</strong> of {files.length} ticked
        </span>
        <button className="btn small ghost" onClick={() => setUnticked(chosen.length ? new Set(files.map((f) => f.id)) : new Set())}>
          {chosen.length ? 'Untick all' : 'Tick all'}
        </button>
        <button className="btn small danger" disabled={!chosen.length || removing} onClick={removeChosen}>
          {removing ? 'Removing…' : `Remove ${chosen.length}`}
        </button>
      </div>
      <p className="small muted">Untick anything that is study material, or tap its name to open it and check.</p>
      <div className="file-list">
        {files.map((f) => (
          <label key={f.id} className={`file-row pick ${unticked.has(f.id) ? 'off' : ''}`}>
            <input type="checkbox" checked={!unticked.has(f.id)} onChange={() => toggle(f.id)} />
            <Sheetlet f={f} />
            <span className="file-text">
              <Link to={`/read/${f.id}`} onClick={(e) => e.stopPropagation()}>
                <strong>{f.title}</strong>
              </Link>
              <span className="file-facts">{f.reason}</span>
            </span>
          </label>
        ))}
      </div>
    </>
  );
}

export function SearchPage() {
  const lib = useLibrary();
  const recent = reading(lib).slice(0, 8);
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return lib.files
      .filter((f) => f.section !== 'skip')
      .map((f) => {
        const hay = `${f.title} ${f.file_name} ${unitLabel(f.unit)}`.toLowerCase();
        const score = words.reduce((s, w) => s + (hay.includes(w) ? (f.title.toLowerCase().includes(w) ? 2 : 1) : -100), 0);
        return { f, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || byTitle(a.f, b.f))
      .slice(0, 100)
      .map((r) => r.f);
  }, [q, lib.files]);
  return (
    <div className="page">
      <input className="search-input" type="search" autoFocus aria-label="Search your files" placeholder="Search files and units" value={q} onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
      <div style={{ marginTop: 14 }}>
        {q ? (
          <FileList files={results} showUnit empty={`No file or unit matches “${q}”. Try one word from its name.`} />
        ) : (
          recent.length > 0 && (
            <>
              <h2>Opened lately</h2>
              <FileList files={recent} showUnit />
            </>
          )
        )}
      </div>
    </div>
  );
}
