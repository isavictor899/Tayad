import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLibrary } from '../library';
import { MIME, readerFor, type FileReader } from '../lib/files';
import { openWithOtherApp } from '../lib/files/android';
import { localIndex, logReading, setStatus } from '../lib/library';
import { isApp } from '../lib/native';
import { supabase } from '../lib/supabase';
import { unitLabel } from '../lib/units';
import { DocxView } from '../components/viewer/DocxView';
import { ImageView } from '../components/viewer/ImageView';
import { PdfView } from '../components/viewer/PdfView';
import { PptxView } from '../components/viewer/PptxView';
import { MoveDialog } from '../components/Files';
import { Icon } from '../components/ui';

const IMAGES = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];

export function ReaderPage() {
  const { id } = useParams();
  const lib = useLibrary();
  const nav = useNavigate();
  const f = id ? lib.byId.get(id) : undefined;
  const saved = f ? lib.progress.get(f.id) : undefined;
  const [reader, setReader] = useState<FileReader | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pos, setPos] = useState({ page: saved?.position ?? 1, total: saved?.total ?? 0 });
  const [zoom, setZoom] = useState(1);
  const [night, setNight] = useState(() => localStorage.getItem('tayad-night') === '1');
  const [jump, setJump] = useState<{ page: number; n: number } | undefined>();
  const [moving, setMoving] = useState(false);
  const local = f ? localIndex.get(f.fingerprint) : undefined;

  useEffect(() => {
    if (!f || !local) return;
    let alive = true;
    readerFor(local.ref, local.size)
      .then((r) => alive && setReader(r))
      .catch((e) => setProblem(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [f?.id, local]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reading time: counts while the page is on screen and you've touched it in the last 2 minutes.
  const seconds = useRef(0);
  const lastTouch = useRef(Date.now());
  const posRef = useRef(pos);
  posRef.current = pos;
  const savedPos = useRef<string>('');
  const flush = useCallback(() => {
    if (!f) return;
    const where = `${posRef.current.page}/${posRef.current.total}`;
    if (seconds.current < 5 && where === savedPos.current) return;
    savedPos.current = where;
    const s = seconds.current;
    seconds.current = 0;
    const p = posRef.current;
    lib.patchProgress(f.id, { position: p.page, total: p.total || null, last_opened_at: new Date().toISOString(), seconds: (lib.progress.get(f.id)?.seconds ?? 0) + s });
    logReading(f, s, p.page, p.total || null).catch(() => (seconds.current += s));
  }, [f, lib]);
  useEffect(() => {
    if (!f) return;
    const touch = () => (lastTouch.current = Date.now());
    const events = ['scroll', 'pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastTouch.current < 120_000) seconds.current += 1;
    }, 1000);
    const save = window.setInterval(flush, 30_000);
    const hide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', hide);
    // Opening counts as "last opened", even before any reading time.
    lib.patchProgress(f.id, { last_opened_at: new Date().toISOString() });
    void logReading(f, 0, saved?.position ?? 1, saved?.total ?? null).catch(() => {});
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(tick);
      window.clearInterval(save);
      document.removeEventListener('visibilitychange', hide);
      flush();
    };
  }, [f?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPage = useCallback((page: number, total: number) => setPos({ page, total }), []);
  // First time a PDF or slides open: remember how many pages it has.
  useEffect(() => {
    if (!f || !pos.total || f.pages || f.ext === 'docx') return;
    lib.patchFile(f.id, { pages: pos.total });
    void supabase.from('tayad_files').update({ pages: pos.total }).eq('id', f.id);
  }, [f?.id, pos.total]); // eslint-disable-line react-hooks/exhaustive-deps
  const onError = useCallback((e: unknown) => setProblem(e instanceof Error ? e.message : String(e)), []);
  const toggleNight = () => {
    setNight((n) => {
      localStorage.setItem('tayad-night', n ? '0' : '1');
      return !n;
    });
  };
  const done = async () => {
    if (!f) return;
    flush();
    await setStatus(f.id, 'done');
    lib.patchProgress(f.id, { status: 'done' });
    nav(-1);
  };

  const viewer = useMemo(() => {
    if (!f || !reader) return null;
    const ext = f.ext;
    if (ext === 'pdf') return <PdfView reader={reader} fileId={f.id} startPage={saved?.position ?? 1} zoom={zoom} onPage={onPage} onError={onError} jumpTo={jump} />;
    if (ext === 'docx') return <DocxView reader={reader} onProgress={(pct) => setPos({ page: pct, total: 100 })} onError={onError} />;
    if (ext === 'pptx') return <PptxView reader={reader} startSlide={saved?.position ?? 1} onSlide={onPage} onError={onError} />;
    if (IMAGES.includes(ext)) return <ImageView reader={reader} type={MIME[ext] ?? 'image/png'} onError={onError} />;
    if (ext === 'txt' || ext === 'md') return <TextView reader={reader} />;
    return null;
  }, [f, reader, zoom, jump]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!f) return <ReaderShell title="Not found" back={() => nav('/')}><p className="muted pad">This file isn't in your library.</p></ReaderShell>;

  const away = lib.elsewhere(f);
  const oldFormat = ['ppt', 'doc', 'rtf', 'odt', 'odp', 'epub'].includes(f.ext);
  const posText = !pos.total ? '' : f.ext === 'docx' ? `${pos.page}%` : `${f.ext === 'pptx' ? 'Slide ' : ''}${pos.page} / ${pos.total}`;

  return (
    <ReaderShell
      title={f.title}
      sub={unitLabel(f.unit)}
      back={() => (window.history.length > 1 ? nav(-1) : nav('/'))}
      night={night}
      tools={
        <>
          {f.ext === 'pdf' && pos.total > 0 && (
            <>
              <PageJump page={pos.page} total={pos.total} onJump={(p) => setJump({ page: p, n: Date.now() })} />
              <button className="icon-btn" aria-label="Smaller" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}>
                <Icon name="minus" />
              </button>
              <button className="icon-btn" aria-label="Bigger" onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(1)))}>
                <Icon name="plus" />
              </button>
            </>
          )}
          {f.ext !== 'pdf' && posText && <span className="small muted">{posText}</span>}
          {['pdf', 'docx'].includes(f.ext) && (
            <button className={`icon-btn ${night ? 'on' : ''}`} aria-label="Night reading" title="Night reading" onClick={toggleNight}>
              <Icon name="night" />
            </button>
          )}
          <button className="icon-btn" aria-label="Move" title="Move to another shelf" onClick={() => setMoving(true)}>
            <Icon name="move" />
          </button>
          <button className="btn small" onClick={done} title="Mark as finished">
            <Icon name="check" size={16} /> Done
          </button>
        </>
      }
    >
      {moving && <MoveDialog f={f} onClose={() => setMoving(false)} />}
      {problem ? (
        <div className="pad stack">
          <div className="notice error">Couldn't open this file: {problem}</div>
          <button className="btn" onClick={() => lib.rescan()}>Look for it again</button>
        </div>
      ) : !local ? (
        !lib.indexed ? (
          <div className="viewer-loading">Finding the file on this device…</div>
        ) : (
          <div className="pad stack" style={{ maxWidth: 560 }}>
            <h2 style={{ marginTop: 0 }}>This file isn't on this {isApp ? 'phone' : 'computer'}</h2>
            <p className="muted">{away.length ? `It's on your ${away.join(' and ')}.` : 'It was found on another device.'} Send it here with X Beam, into a folder Tayad watches, and it will open here with your place kept.</p>
            <p className="small muted">File name: {f.file_name}</p>
            <Link className="btn" to="/folders">Folders Tayad watches</Link>
          </div>
        )
      ) : oldFormat ? (
        <OldFormat f={f} ref_={local.ref} reader={reader} />
      ) : (
        viewer ?? <div className="viewer-loading">Opening…</div>
      )}
    </ReaderShell>
  );
}

function ReaderShell({ title, sub, back, tools, night, children }: { title: string; sub?: string; back: () => void; tools?: React.ReactNode; night?: boolean; children: React.ReactNode }) {
  return (
    <div className={`reader ${night ? 'night' : ''}`}>
      <header className="reader-bar">
        <button className="icon-btn" onClick={back} aria-label="Back">
          <Icon name="back" />
        </button>
        <div className="reader-title">
          <strong>{title}</strong>
          {sub && <span className="small muted">{sub}</span>}
        </div>
        <div className="reader-tools">{tools}</div>
      </header>
      <div className="reader-body">{children}</div>
    </div>
  );
}

function PageJump({ page, total, onJump }: { page: number; total: number; onJump: (p: number) => void }) {
  const [v, setV] = useState('');
  return (
    <form
      className="page-jump"
      onSubmit={(e) => {
        e.preventDefault();
        const n = parseInt(v, 10);
        if (n) onJump(n);
        setV('');
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <input inputMode="numeric" aria-label="Go to page" placeholder={String(page)} value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} />
      <span className="small muted">/ {total}</span>
    </form>
  );
}

function OldFormat({ f, ref_, reader }: { f: { file_name: string; ext: string }; ref_: unknown; reader: FileReader | null }) {
  const download = async () => {
    if (!reader) return;
    const url = URL.createObjectURL(await reader.blob(MIME[f.ext]));
    const a = document.createElement('a');
    a.href = url;
    a.download = f.file_name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="pad stack" style={{ maxWidth: 560 }}>
      <h2 style={{ marginTop: 0 }}>Old {f.ext.toUpperCase()} file</h2>
      <p className="muted">
        Tayad can't show the old {f.ext === 'ppt' ? 'PowerPoint (.ppt)' : f.ext === 'doc' ? 'Word (.doc)' : f.ext} format inside the app.
        {isApp ? ' Open it in WPS Office, PowerPoint or another app on your phone.' : ' Open a copy in PowerPoint or Word on this computer, or save it as .pptx/.docx once and Tayad will show it here.'}
      </p>
      {isApp && typeof ref_ === 'string' ? (
        <button className="btn primary" onClick={() => openWithOtherApp(ref_, MIME[f.ext])}>
          <Icon name="open" size={16} /> Open with another app
        </button>
      ) : (
        <button className="btn primary" onClick={download}>
          Download a copy to open
        </button>
      )}
    </div>
  );
}

function TextView({ reader }: { reader: FileReader }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    reader.blob().then((b) => b.text()).then(setText);
  }, [reader]);
  return <pre className="text-view">{text ?? 'Opening…'}</pre>;
}
