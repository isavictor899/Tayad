import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useLibrary } from '../library';
import { looksUnrelated, REMOVED, type LibFile } from '../lib/library';
import { CLINICAL_KINDS, ROTATIONS, rotationOf, unitById, unitLabel } from '../lib/units';
import { FileList, MoveDialog } from '../components/Files';
import { Bar, Head, Icon } from '../components/ui';
import { ScanBanner } from './HomePage';

const byTitle = (a: LibFile, b: LibFile) => a.title.localeCompare(b.title, undefined, { numeric: true });
const inRot = (f: LibFile, rot: string) => f.unit === rot || f.unit?.startsWith(rot + '.');

function useShelf(section: LibFile['section']) {
  const lib = useLibrary();
  return lib.files.filter((f) => f.section === section);
}

function doneShare(files: LibFile[], progress: ReturnType<typeof useLibrary>['progress']) {
  if (!files.length) return 0;
  return files.filter((f) => progress.get(f.id)?.status === 'done').length / files.length;
}

export function NotesPage() {
  const lib = useLibrary();
  const notes = useShelf('notes');
  return (
    <>
      <Head eyebrow="Notes" title="By rotation" sub={`${notes.length} file${notes.length === 1 ? '' : 's'}, sorted from your folders`} />
      <div className="tiles">
        {ROTATIONS.map((r) => {
          const files = notes.filter((f) => inRot(f, r.id));
          const opened = files.filter((f) => lib.progress.has(f.id)).length;
          return (
            <Link key={r.id} to={`/unit/${r.id}`} className={`tile rot-${r.id}`}>
              <span className="tile-name">{r.name}</span>
              <span className="muted small">
                {files.length} file{files.length === 1 ? '' : 's'} · {r.units.length ? `${r.units.length} units` : 'one shelf'}
              </span>
              <Bar value={opened} max={files.length || 1} />
              <span className="small muted">{opened ? `${opened} opened · ${Math.round(doneShare(files, lib.progress) * 100)}% finished` : 'Not started'}</span>
            </Link>
          );
        })}
      </div>
      <p className="small muted">Files Tayad couldn't place are in <Link to="/sort">To sort</Link>.</p>
    </>
  );
}

export function UnitPage() {
  const { id = '' } = useParams();
  const lib = useLibrary();
  const rot = rotationOf(id);
  const unit = unitById(id);
  if (!rot || !unit) return <p className="muted">Unknown unit.</p>;
  const isRotation = rot.id === id;
  const all = lib.files.filter((f) => f.section !== 'skip');
  const here = (f: LibFile) => (isRotation ? f.unit === id : f.unit === id);
  const notes = all.filter((f) => f.section === 'notes' && here(f));
  const lectures = notes.filter((f) => f.kind !== 'textbook').sort(byTitle);
  const books = notes.filter((f) => f.kind === 'textbook').sort(byTitle);
  const clin = all.filter((f) => f.section === 'clinicals' && (isRotation ? inRot(f, id) : f.unit === id));
  const papers = all.filter((f) => f.section === 'past_papers' && (isRotation ? inRot(f, id) : f.unit === id));
  return (
    <>
      <Head
        eyebrow={isRotation ? 'Notes' : rot.name}
        title={unit.name}
        sub={isRotation && rot.units.length ? `${all.filter((f) => f.section === 'notes' && inRot(f, id)).length} files in ${rot.units.length} units` : undefined}
        right={!isRotation ? <Link className="btn small" to={`/unit/${rot.id}`}><Icon name="back" size={16} /> {rot.short ?? rot.name}</Link> : undefined}
      />
      {isRotation && rot.units.length > 0 && (
        <div className="unit-grid">
          {rot.units.map((u) => {
            const files = all.filter((f) => f.section === 'notes' && f.unit === u.id);
            const opened = files.filter((f) => lib.progress.has(f.id)).length;
            return (
              <Link key={u.id} to={`/unit/${u.id}`} className="unit-card">
                <strong>{u.name}</strong>
                <span className="muted small">{files.length ? `${files.length} file${files.length === 1 ? '' : 's'}` : 'No notes yet'}</span>
                {files.length > 0 && <Bar value={opened} max={files.length} />}
              </Link>
            );
          })}
        </div>
      )}
      {lectures.length > 0 && <h2>{isRotation && rot.units.length ? `General ${rot.short ?? rot.name} notes` : 'Lecture notes'}</h2>}
      <FileList files={lectures} />
      {books.length > 0 && <h2>Textbooks</h2>}
      <FileList files={books} />
      {clin.length > 0 && (
        <>
          <h2>Clinicals</h2>
          <FileList files={clin.sort(byTitle)} showUnit={isRotation} />
        </>
      )}
      {papers.length > 0 && (
        <>
          <h2>Past papers</h2>
          <FileList files={papers.sort(byTitle)} showUnit={isRotation} />
        </>
      )}
      {!lectures.length && !books.length && !clin.length && !papers.length && !(isRotation && rot.units.length) && <p className="muted">Nothing here yet.</p>}
    </>
  );
}

function RotationChips({ value, onChange, counts }: { value: string; onChange: (v: string) => void; counts: Record<string, number> }) {
  return (
    <div className="chips" style={{ marginBottom: 14 }}>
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
    <>
      <Head eyebrow="Clinicals" title="Clerkship & skills" sub="History taking, examination, protocols, OSCEs" />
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
    </>
  );
}

export function PapersPage() {
  const files = useShelf('past_papers');
  const { rot, setRot, counts, shown } = useRotationFilter(files);
  const groups = [...ROTATIONS.map((r) => ({ id: r.id, name: r.name })), { id: 'none', name: 'General / mixed' }];
  return (
    <>
      <Head eyebrow="Past papers" title="Exams, CATs & MCQs" sub={`${files.length} paper${files.length === 1 ? '' : 's'}`} />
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
    </>
  );
}

export function SortPage() {
  const lib = useLibrary();
  const [moving, setMoving] = useState<LibFile | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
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
    if (!confirm(`Remove “${f.title}” from Tayad?\n\nThe file itself stays on your device; Tayad just won't show it or add it back.`)) return;
    await lib.remove(f.id);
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
    <>
      <Head
        eyebrow="To sort"
        title={lib.toSort.length ? `${lib.toSort.length} file${lib.toSort.length === 1 ? '' : 's'} to place` : 'All sorted'}
        sub="Tayad wasn't sure about these. Place one and it remembers, or remove what isn't study material."
        right={
          lib.toSort.length > 0 ? (
            <button className="btn primary" onClick={deeper} disabled={busy || !!lib.scanning}>
              <Icon name="refresh" size={16} /> {busy ? 'Reading…' : 'Look deeper'}
            </button>
          ) : undefined
        }
      />
      {busy && lib.scanning?.phase === 'deep' && <ScanBanner />}
      {note && <div className="notice">{note}</div>}
      <div className="tabs-row">
        <button className={tab === 'place' ? 'on' : ''} onClick={() => setTab('place')}>
          To place <span className="count">{toPlace.length}</span>
        </button>
        <button className={tab === 'remove' ? 'on' : ''} onClick={() => setTab('remove')}>
          Probably not notes <span className="count">{flagged.length}</span>
        </button>
      </div>
      {tab === 'remove' ? (
        <RemoveTab files={flagged} onDeeper={deeper} busy={busy} />
      ) : (
      <>
      <p className="small muted">“Look deeper” reads the first 3 pages or slides of each file below and sorts it again by what it says.</p>
      <div className="file-list">
        {toPlace.map((f) => (
          <div key={f.id} className="file-row">
            <Link to={`/read/${f.id}`} className="file-main">
              <span className={`ext ext-${f.ext}`}>{f.ext.toUpperCase().slice(0, 4)}</span>
              <span className="file-text">
                <strong>{f.title}</strong>
                <span className="muted small">
                  {f.unit ? `Best guess: ${unitLabel(f.unit)} · ` : ''}
                  {unrelated(f) ? <span className="away-tag">{f.reason}</span> : f.reason}
                </span>
              </span>
            </Link>
            <div className="row-actions">
              <button className="btn small" onClick={() => setMoving(f)}>Place</button>
              <button className={`btn small ${unrelated(f) ? 'danger' : 'ghost'}`} onClick={() => remove(f)}>Remove</button>
            </div>
          </div>
        ))}
      </div>
      </>
      )}
      {moving && <MoveDialog f={moving} onClose={() => setMoving(null)} />}
      <h2>Not notes</h2>
      <p className="muted small">Videos, screenshots and personal files Tayad keeps out of your shelves ({hidden.length}).</p>
      <button className="btn small" onClick={() => setShowHidden((s) => !s)}>{showHidden ? 'Hide list' : 'Show list'}</button>
      {showHidden && (
        <div className="file-list" style={{ marginTop: 10 }}>
          {hidden.map((f) => (
            <div key={f.id} className="file-row">
              <span className="file-main">
                <span className={`ext ext-${f.ext}`}>{f.ext.toUpperCase().slice(0, 4)}</span>
                <span className="file-text">
                  <strong>{f.file_name}</strong>
                  <span className="muted small">{f.reason}</span>
                </span>
              </span>
              <button className="btn small" onClick={() => setMoving(f)}>It's notes</button>
            </div>
          ))}
        </div>
      )}
      {lib.removed.length > 0 && (
        <>
          <h2>Removed</h2>
          <p className="muted small">{lib.removed.length} file{lib.removed.length === 1 ? '' : 's'} you took out of Tayad. They're still on your device.</p>
          <button className="btn small" onClick={() => setShowRemoved((s) => !s)}>{showRemoved ? 'Hide list' : 'Show list'}</button>
          {showRemoved && (
            <div className="file-list" style={{ marginTop: 10 }}>
              {lib.removed.sort(byTitle).map((f) => (
                <div key={f.id} className="file-row">
                  <span className="file-main">
                    <span className={`ext ext-${f.ext}`}>{f.ext.toUpperCase().slice(0, 4)}</span>
                    <span className="file-text">
                      <strong>{f.file_name}</strong>
                    </span>
                  </span>
                  <button className="btn small" onClick={() => lib.restore(f.id)}>Put back</button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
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
    if (!confirm(`Remove ${chosen.length} file${chosen.length === 1 ? '' : 's'} from Tayad?\n\nThe files themselves stay on your device; Tayad just stops showing them and won't add them back. You can put any back from the Removed list.`)) return;
    setRemoving(true);
    try {
      await lib.remove(chosen.map((f) => f.id));
      setDone(chosen.length);
      setUnticked(new Set());
    } finally {
      setRemoving(false);
    }
  };
  if (!files.length)
    return (
      <div className="card stack">
        <span>{done ? `Removed ${done} file${done === 1 ? '' : 's'}.` : 'Nothing flagged yet.'}</span>
        <span className="small muted">“Look deeper” reads the first 3 pages of every file in To sort. Files that match no unit, or have no readable text, show up here.</span>
        <button className="btn" onClick={onDeeper} disabled={busy}>
          <Icon name="refresh" size={16} /> {busy ? 'Reading…' : 'Look deeper'}
        </button>
      </div>
    );
  return (
    <>
      <div className="remove-bar card">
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
            <span className={`ext ext-${f.ext}`}>{f.ext.toUpperCase().slice(0, 4)}</span>
            <span className="file-text">
              <Link to={`/read/${f.id}`} onClick={(e) => e.stopPropagation()}>
                <strong>{f.title}</strong>
              </Link>
              <span className="muted small">{f.reason}</span>
            </span>
          </label>
        ))}
      </div>
    </>
  );
}

export function SearchPage() {
  const lib = useLibrary();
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
    <>
      <Head eyebrow="Search" title="Find a file" />
      <input className="search-input" autoFocus placeholder="e.g. heart failure, breech, ETAT, Davidson" value={q} onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
      <div style={{ marginTop: 14 }}>
        <FileList files={results} showUnit empty={q ? 'Nothing matches.' : undefined} />
      </div>
    </>
  );
}
