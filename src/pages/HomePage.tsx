import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, set } from 'idb-keyval';
import { useLibrary } from '../library';
import { getClasses, getReminders, getSettings, type Settings } from '../lib/api';
import { classesOn } from '../lib/timetable';
import { balance, MAIN, type Balance } from '../lib/insights';
import { readingLog } from '../lib/library';
import { syncNotifications, type ClassRow } from '../lib/notify';
import { heroPicks, justAdded, queued, reading, share, type HeroPick } from '../lib/pick';
import { ROTATIONS, rotationOf } from '../lib/units';
import { sendWidgetClasses } from '../lib/widget';
import { CoverArt } from '../components/CoverArt';
import { Lane, rotOf, TvCard } from '../components/Files';
import { RotationPoster } from '../components/RotationPoster';
import { Bar, Icon, plural } from '../components/ui';

const HOME_CACHE = 'tayad-home';
interface HomeCache {
  log: Awaited<ReturnType<typeof readingLog>>;
  classes: ClassRow[];
  settings: Settings;
}

export function HomePage() {
  const lib = useLibrary();
  const [bal, setBal] = useState<Balance | null>(null);
  const [classes, setClasses] = useState<ClassRow[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    let alive = true;
    let fresh = false;
    const show = (c: HomeCache) => {
      setBal(balance(c.log, new Date(), 28));
      setClasses(c.classes);
      setSettings(c.settings);
    };
    get(HOME_CACHE)
      .then((c: HomeCache | undefined) => c && alive && !fresh && show(c))
      .catch(() => {});
    Promise.all([readingLog(28), getClasses(), getSettings()])
      .then(([log, cls, st]) => {
        if (!alive) return;
        fresh = true;
        const c = { log, classes: cls, settings: st };
        show(c);
        void set(HOME_CACHE, c).catch(() => {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [lib.progress]);
  // Evening notes for dated lectures are set four weeks ahead, so top them up whenever the app opens.
  useEffect(() => {
    Promise.all([getReminders(), getClasses(), getSettings()])
      .then(([r, c, s]) => {
        sendWidgetClasses(c);
        return syncNotifications(r, c, s.class_digest_time, s.notify_classes);
      })
      .catch(() => {});
  }, []);

  const picks = useMemo(() => heroPicks(lib, bal), [lib, bal]);
  const onNow = reading(lib).slice(picks.length ? 1 : 0, 13);
  const next = queued(lib);
  const added = justAdded(lib.files);

  return (
    <div className="home">
      <Hero key={picks.map((p) => p.file.id).join()} picks={picks} />
      <div className="page">
        {lib.hasFolders === false && (
          <Link to="/folders" className="line-link">
            <Icon name="folder" />
            <span>
              <strong>Choose your notes folder</strong>
              <span className="file-facts">Files on this device open once Tayad knows where they are.</span>
            </span>
            <Icon name="chevron" size={18} />
          </Link>
        )}
        <ScanLine />
        {!lib.scanning && lib.toSort.length > 0 && (
          <Link to="/sort" className="line-link">
            <Icon name="sort" />
            <span>
              <strong>{plural(lib.toSort.length, 'file')} without a unit</strong>
              <span className="file-facts">Tayad couldn't tell where {lib.toSort.length === 1 ? 'it goes' : 'they go'}.</span>
            </span>
            <Icon name="chevron" size={18} />
          </Link>
        )}
        <Day classes={classes} exam={settings?.exam_date ?? null} />
      </div>
      {onNow.length > 0 && <Lane title="Keep reading">{onNow.map((f) => <TvCard key={f.id} f={f} />)}</Lane>}
      {next.length > 0 && <Lane title="Read next">{next.map((f) => <TvCard key={f.id} f={f} />)}</Lane>}
      {added.length > 0 && <Lane title="New in your folders">{added.map((f) => <TvCard key={f.id} f={f} />)}</Lane>}
      <Lane title="Rotations" action={<Link to="/notes">See all</Link>}>
        {ROTATIONS.map((r) => (
          <RotationPoster key={r.id} id={r.id} />
        ))}
      </Lane>
      {bal && bal.total > 0 && <Balanced bal={bal} />}
    </div>
  );
}

function Hero({ picks }: { picks: HeroPick[] }) {
  const lib = useLibrary();
  const [at, setAt] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const empty = !lib.files.some((f) => f.section !== 'skip');
  if (!picks.length)
    return (
      <div className="hero">
        <div className="hero-slide rot-none">
          <div className="hero-art"><CoverArt unit={null} bare /></div>
          <div className="hero-copy">
            <h1>{empty ? 'Show Tayad your notes' : 'What are you reading first?'}</h1>
            <p>{empty ? 'Pick the folder they live in. Tayad sorts every file into its unit.' : 'Open any file and Tayad keeps your page.'}</p>
            <div className="hero-actions">
              <Link className="btn primary" to={empty ? '/folders' : '/notes'}>{empty ? 'Choose a folder' : 'Browse notes'}</Link>
            </div>
          </div>
        </div>
      </div>
    );
  return (
    <div className="hero">
      <div className="hero-row" ref={row} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {picks.map((p) => {
          const prog = lib.progress.get(p.file.id);
          const listed = lib.readNext.includes(p.file.id);
          return (
            <div key={p.file.id} className={`hero-slide rot-${rotOf(p.file)}`}>
              <div className="hero-art"><CoverArt unit={p.file.unit} bare /></div>
              <div className="hero-copy">
                <h1 className={p.title.length > 44 ? 'long' : ''}>{p.title}</h1>
                <p>{p.action === 'Continue' && rotationOf(p.file.unit) ? `${rotationOf(p.file.unit)!.name}, ${p.line.charAt(0).toLowerCase()}${p.line.slice(1)}` : p.line}</p>
                {prog?.total ? <Bar value={share(prog)} rot={rotOf(p.file)} /> : null}
                <div className="hero-actions">
                  <Link className="btn primary" to={`/read/${p.file.id}`}>
                    <Icon name="play" filled size={18} /> {p.action}
                  </Link>
                  {!prog && !listed && (
                    <button className="btn" onClick={() => lib.toggleReadNext(p.file.id)}>
                      <Icon name="plus" size={18} /> Read next
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {picks.length > 1 && (
        <div className="hero-dots">
          {picks.map((p, i) => (
            <button key={p.file.id} className={i === at ? 'on' : ''} aria-label={`Show ${p.title}`} onClick={() => row.current?.scrollTo({ left: i * row.current.clientWidth, behavior: 'smooth' })} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Today's classes, or tomorrow's once the day is over, with the one that's on now picked out. */
function Day({ classes, exam }: { classes: ClassRow[] | null; exam: string | null }) {
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const on = (d: Date) => classesOn(classes ?? [], d);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const later = on(now).filter((c) => (c.ends ?? c.starts) >= hm);
  const isTomorrow = !later.length && now.getHours() >= 15;
  const list = isTomorrow ? on(tomorrow) : on(now);
  const nextId = isTomorrow ? null : later[0]?.id;
  const days = exam ? Math.ceil((new Date(exam).getTime() - now.getTime()) / 86400e3) : null;
  if (classes === null) return null;
  return (
    <section className="day">
      <div className="lane-head">
        <h2>{isTomorrow ? 'Tomorrow' : now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</h2>
        {days !== null && days > 0 ? <span className="exam-days">{plural(days, 'day')} to exams</span> : <Link to="/schedule">Timetable</Link>}
      </div>
      {list.length ? (
        <ol className="agenda">
          {list.map((c) => (
            <li key={c.id} className={c.id === nextId ? 'now' : !isTomorrow && (c.ends ?? c.starts) < hm ? 'past' : ''}>
              <time>{c.starts}</time>
              <span>
                <strong>{c.title}</strong>
                {(c.course || c.venue || c.lecturer) && <span className="file-facts">{[c.course, c.venue, c.lecturer].filter(Boolean).join(', ')}</span>}
              </span>
              {c.id === nextId && <em>{c.starts <= hm ? 'On now' : 'Next'}</em>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">
          {classes.length ? `No classes ${isTomorrow ? 'tomorrow' : 'today'}.` : <><Link to="/schedule">Add your timetable</Link> to see your classes here.</>}
        </p>
      )}
    </section>
  );
}

const time = (s: number) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s === 0 ? 'none' : s < 60 ? '<1 min' : `${Math.round(s / 60)} min`);

function Balanced({ bal }: { bal: Balance }) {
  const rows = bal.perRotation.filter((r) => (MAIN as readonly string[]).includes(r.id) || r.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  const max = Math.max(...rows.map((r) => r.seconds), 1);
  return (
    <section className="page balance">
      <div className="lane-head">
        <h2>Where your time went</h2>
        <span className="muted">Last 28 days</span>
      </div>
      {rows.map((r) => (
        <Link key={r.id} to={`/unit/${r.id}`} className="balance-row">
          <span>{r.name}</span>
          <Bar value={r.seconds} max={max} rot={r.id} />
          <span className="num">{time(r.seconds)}</span>
        </Link>
      ))}
      {bal.notes.filter((n) => n.kind === 'too_much' || n.kind === 'good').map((n) => (
        <p key={n.text}>{n.text}</p>
      ))}
    </section>
  );
}

export function ScanLine() {
  const { scanning } = useLibrary();
  if (!scanning) return null;
  const { phase, done, total, folder } = scanning;
  const text =
    phase === 'listing' ? `Looking through ${folder ?? 'your folders'}, ${done} files so far`
    : phase === 'reading' ? `Checking files, ${done} of ${total}`
    : phase === 'sorting' ? `Sorting new files, ${done} of ${total}`
    : phase === 'saving' ? 'Saving'
    : phase === 'deep' ? `Reading first pages, ${done} of ${total}`
    : 'Finishing';
  return (
    <div className="scan-line" role="status">
      <span>{text}</span>
      {total > 0 && <Bar value={done} max={total} />}
    </div>
  );
}
