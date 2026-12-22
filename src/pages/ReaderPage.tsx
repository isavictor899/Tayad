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
import { MAX_ZOOM, MIN_ZOOM, ZoomPane, type ZoomHandle } from '../components/viewer/ZoomPane';
import { FileMenu, Sheetlet } from '../components/Files';
import { toastError } from '../components/Toast';
import { Icon } from '../components/ui';
import { haptic } from '../lib/haptic';
import { nextUp } from '../lib/pick';

const IMAGES = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];
const ZOOM_STEP = 0.25;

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
  const pane = useRef<ZoomHandle>(null);
  useEffect(() => setZoom(1), [f?.id]);
  const [night, setNight] = useState(() => localStorage.getItem('tayad-night') === '1');
  const [jump, setJump] = useState<{ page: number; n: number } | undefined>();
  const [menu, setMenu] = useState(false);
  const [bars, setBars] = useState(true);
  const quiet = useRef(0);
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

  // The first report is the viewer jumping to your saved page, not you scrolling: keep the bars.
  const opened = useRef(false);
  const onPage = useCallback((page: number, total: number) => {
    if (!opened.current) {
      opened.current = true;
      quiet.current = Date.now() + 1200;
      setBars(true);
    }
    setPos({ page, total });
  }, []);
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
    try {
      await setStatus(f.id, 'done');
      lib.patchProgress(f.id, { status: 'done' });
      haptic.done();
    } catch (e) {
      toastError(e);
    }
  };

  // The bars leave while you read down and come back when you scroll up, tap, or reach the end.
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      const h = document.documentElement;
      const atEnd = y + window.innerHeight > h.scrollHeight - 80;
      if (Date.now() < quiet.current) {
        last = y;
        return;
      }
      if (y < 40 || atEnd) setBars(true);
      else if (y > last + 6) setBars(false);
      else if (y < last - 24) setBars(true);
      else if (y <= last) return;
      last = y;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  // Zooming moves the page under you; that isn't scrolling, so the bars stay as they are.
  const onZoom = useCallback((z: number) => {
    quiet.current = Date.now() + 400;
    setZoom(z);
  }, []);
  const goTo = (n: number) => {
    if (!f) return;
    quiet.current = Date.now() + 700;
    if (f.ext === 'pdf') setJump({ page: n, n: Date.now() });
    else if (f.ext === 'pptx') document.querySelector(`[data-slide="${n}"]`)?.scrollIntoView({ block: 'center' });
    else if (f.ext === 'docx') {
      const h = document.querySelector('.docx-host');
      if (h) window.scrollTo(0, (n / 100) * (h.scrollHeight - window.innerHeight));
    }
  };

  const viewer = useMemo(() => {
    if (!f || !reader) return null;
    const ext = f.ext;
    if (ext === 'pdf') return <PdfView reader={reader} fileId={f.id} startPage={saved?.position ?? 1} zoom={zoom} onPage={onPage} onError={onError} jumpTo={jump} />;
    if (ext === 'docx') return <DocxView reader={reader} startPct={saved?.total === 100 ? saved.position : 0} onProgress={(pct) => onPage(pct, 100)} onError={onError} />;
    if (ext === 'pptx') return <PptxView reader={reader} startSlide={saved?.position ?? 1} onSlide={onPage} onError={onError} />;
    if (IMAGES.includes(ext)) return <ImageView reader={reader} type={MIME[ext] ?? 'image/png'} onError={onError} />;
    if (ext === 'txt' || ext === 'md') return <TextView reader={reader} />;
    return null;
  }, [f, reader, zoom, jump]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!f) return <ReaderShell title="Not found" bars back={() => nav('/')}><p className="pad">This file isn't in your library.</p></ReaderShell>;

  const away = lib.elsewhere(f);
  const oldFormat = ['ppt', 'doc', 'rtf', 'odt', 'odp', 'epub'].includes(f.ext);
  const next = nextUp(lib, f);
  const finished = lib.progress.get(f.id)?.status === 'done';

  return (
    <ReaderShell
      title={f.title}
      sub={unitLabel(f.unit)}
      back={() => (window.history.length > 1 ? nav(-1) : nav('/'))}
      night={night}
      bars={bars}
      onTap={() => setBars((b) => !b)}
      tools={
        <>
          {['pdf', 'docx'].includes(f.ext) && (
            <button className={`icon-btn ${night ? 'on' : ''}`} aria-label="Night reading" title="Night reading" onClick={toggleNight}>
              <Icon name="night" filled={night} />
            </button>
          )}
          <button className="icon-btn" aria-label="More" onClick={() => setMenu(true)}>
            <Icon name="more" size={26} />
          </button>
        </>
      }
      foot={
        viewer && !problem ? (
          <>
            {pos.total > 1 && <Scrubber at={pos.page} total={pos.total} unit={f.ext === 'docx' ? '%' : f.ext === 'pptx' ? 'Slide' : 'Page'} onGo={goTo} />}
            <span className="zoom">
              <button className="icon-btn" aria-label="Smaller" disabled={zoom <= MIN_ZOOM} onClick={() => pane.current?.zoomTo(zoom - ZOOM_STEP)}>
                <Icon name="zoomout" />
              </button>
              <button className="icon-btn" aria-label="Bigger" disabled={zoom >= MAX_ZOOM} onClick={() => pane.current?.zoomTo(zoom + ZOOM_STEP)}>
                <Icon name="zoomin" />
              </button>
            </span>
          </>
        ) : undefined
      }
      end={
        viewer && pos.total > 0 && !problem ? (
          <div className="the-end">
            {finished ? (
              <p className="end-done">
                <Icon name="done" filled /> Finished
                <button className="btn small" onClick={() => setStatus(f.id, 'reading').then(() => lib.patchProgress(f.id, { status: 'reading' }), toastError)}>Undo</button>
              </p>
            ) : (
              <button className="btn primary" onClick={done}><Icon name="check" size={18} /> Mark as finished</button>
            )}
            {next && (
              <Link to={`/read/${next.id}`} replace className="end-next">
                <Sheetlet f={next} />
                <span className="file-text">
                  <span className="file-facts">{lib.readNext.includes(next.id) ? 'Next on your list' : `Next in ${unitLabel(next.unit)}`}</span>
                  <strong>{next.title}</strong>
                </span>
                <Icon name="chevron" size={18} />
              </Link>
            )}
          </div>
        ) : undefined
      }
    >
      {menu && <FileMenu f={f} inReader onClose={() => setMenu(false)} />}
      {problem ? (
        <div className="pad stack">
          <h2>This file didn't open</h2>
          <p className="muted">{problem}</p>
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
        viewer ? <ZoomPane ref={pane} zoom={zoom} onZoom={onZoom}>{viewer}</ZoomPane> : <div className="viewer-loading">Opening…</div>
      )}
    </ReaderShell>
  );
}

interface ShellProps {
  title: string;
  sub?: string;
  back: () => void;
  bars: boolean;
  onTap?: () => void;
  tools?: React.ReactNode;
  foot?: React.ReactNode;
  end?: React.ReactNode;
  night?: boolean;
  children: React.ReactNode;
}
function ReaderShell({ title, sub, back, bars, onTap, tools, foot, end, night, children }: ShellProps) {
  return (
    <div className={`reader ${night ? 'night' : ''} ${bars ? '' : 'bars-off'}`}>
      <header className="reader-bar">
        <button className="icon-btn" onClick={back} aria-label="Back">
          <Icon name="back" />
        </button>
        <div className="reader-title">
          <strong>{title}</strong>
          {sub && <span>{sub}</span>}
        </div>
        {tools}
      </header>
      <div
        className="reader-body"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a, button, input, label, .pad') || window.getSelection()?.toString()) return;
          onTap?.();
        }}
      >
        {children}
      </div>
      {end}
      {foot && <footer className="reader-foot">{foot}</footer>}
    </div>
  );
}

/** Drag to fly through a long book; the page number shows above your thumb. Tap the number to type one. */
function Scrubber({ at, total, unit, onGo }: { at: number; total: number; unit: string; onGo: (n: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const v = drag ?? at;
  const label = unit === '%' ? `${v}%` : `${v} of ${total}`;
  const commit = () => {
    if (drag !== null) onGo(drag);
    setDrag(null);
  };
  const share = (v - 1) / Math.max(1, total - 1);
  return (
    <>
      {typing === null ? (
        <button className="page-now" onClick={() => unit !== '%' && setTyping('')} aria-label={`${label}. Tap to type a page`}>{label}</button>
      ) : (
        <form className="page-now" onSubmit={(e) => (e.preventDefault(), typing && onGo(Math.min(total, Math.max(1, Number(typing)))), setTyping(null))}>
          <input autoFocus inputMode="numeric" aria-label={`Go to ${unit.toLowerCase()}`} placeholder={String(at)} value={typing} onChange={(e) => setTyping(e.target.value.replace(/\D/g, ''))} onBlur={() => setTyping(null)} />
        </form>
      )}
      <span className="scrub" style={{ '--at': share } as React.CSSProperties}>
        {drag !== null && <output>{unit === '%' ? `${v}%` : `${unit} ${v}`}</output>}
        <input
          type="range"
          min={1}
          max={total}
          value={v}
          aria-label="Position in the file"
          aria-valuetext={label}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (n !== drag && total <= 60) haptic.tap();
            setDrag(n);
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onTouchEnd={commit}
        />
      </span>
    </>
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
