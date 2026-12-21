import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLibrary } from '../library';
import { getClasses, getSettings, type Settings } from '../lib/api';
import { balance, MAIN, type Balance } from '../lib/insights';
import { readingLog } from '../lib/library';
import type { ClassRow } from '../lib/notify';
import { DAY_NAMES } from '../lib/timetable';
import { ContinueRow } from '../components/Files';
import { Bar, Icon } from '../components/ui';

export function HomePage() {
  const lib = useLibrary();
  const nav = useNavigate();
  const [bal, setBal] = useState<Balance | null>(null);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    readingLog(28).then((l) => setBal(balance(l))).catch(() => {});
    getClasses().then(setClasses).catch(() => {});
    getSettings().then(setSettings).catch(() => {});
  }, [lib.progress]);

  const now = new Date();
  const today = now.getDay();
  const showTomorrow = now.getHours() >= 17;
  const day = showTomorrow ? (today + 1) % 7 : today;
  const dayClasses = classes.filter((c) => c.day === day).sort((a, b) => a.starts.localeCompare(b.starts));
  const daysLeft = settings?.exam_date ? Math.ceil((new Date(settings.exam_date).getTime() - now.getTime()) / 86400e3) : null;
  const count = (s: string) => {
    const n = lib.files.filter((f) => f.section === s).length;
    return `${n} file${n === 1 ? '' : 's'}`;
  };

  return (
    <>
      <div className="home-head">
        <div>
          <div className="eyebrow">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1 className="title">{daysLeft !== null && daysLeft > 0 ? `${daysLeft} days to your exams` : 'Your notes'}</h1>
        </div>
        <form
          className="home-search"
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get('q');
            nav(`/search?q=${encodeURIComponent(String(q ?? ''))}`);
          }}
        >
          <Icon name="search" size={18} />
          <input name="q" placeholder="Search your notes" />
        </form>
      </div>

      {lib.hasFolders === false && (
        <Link to="/folders" className="card banner">
          <Icon name="folder" />
          <span>
            <strong>Connect your notes folder</strong>
            <span className="muted small">Tayad sorts everything into units, clinicals and past papers. Your files stay where they are.</span>
          </span>
        </Link>
      )}
      {lib.scanning && <ScanBanner />}

      <ContinueRow />

      <div className="grid cols-2">
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>{showTomorrow ? 'Tomorrow' : 'Today'} · {DAY_NAMES[day]}</h3>
            <Link to="/schedule" className="small">Timetable</Link>
          </div>
          {dayClasses.length ? (
            <ul className="classes">
              {dayClasses.map((c) => (
                <li key={c.id}>
                  <span className="class-time">{c.starts}{c.ends ? `–${c.ends}` : ''}</span>
                  <span>
                    <strong>{c.title}</strong>
                    {(c.venue || c.lecturer) && <span className="muted small"> {[c.venue, c.lecturer].filter(Boolean).join(' · ')}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">{classes.length ? 'No classes.' : 'Add your timetable to see classes here and get a reminder the night before.'}</p>
          )}
        </section>

        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>Reading balance · 2 weeks</h3>
            <span className="small muted">{bal ? `${(bal.total / 3600).toFixed(1)} h` : ''}</span>
          </div>
          {bal && bal.total > 0 ? (
            <>
              <div className="balance">
                {bal.perRotation
                  .filter((r) => (MAIN as readonly string[]).includes(r.id) || r.seconds > 0)
                  .map((r) => (
                    <div key={r.id} className={`balance-row rot-${r.id}`}>
                      <span className="small">{r.name}</span>
                      <Bar value={r.seconds} max={Math.max(...bal.perRotation.map((x) => x.seconds))} />
                      <span className="small muted">{r.seconds >= 3600 ? `${(r.seconds / 3600).toFixed(1)} h` : r.seconds > 0 && r.seconds < 60 ? '<1 min' : `${Math.round(r.seconds / 60)} min`}</span>
                    </div>
                  ))}
              </div>
              {bal.notes.map((n, i) => (
                <p key={i} className={`insight ${n.kind}`}>{n.text}</p>
              ))}
            </>
          ) : (
            <p className="muted small">Read in Tayad and it shows which rotations get your time, and which you're leaving behind.</p>
          )}
        </section>
      </div>

      <h2>Shelves</h2>
      <div className="tiles small-tiles">
        <Link to="/notes" className="tile"><span className="tile-name">Notes</span><span className="muted small">{count('notes')}</span></Link>
        <Link to="/clinicals" className="tile"><span className="tile-name">Clinicals</span><span className="muted small">{count('clinicals')}</span></Link>
        <Link to="/papers" className="tile"><span className="tile-name">Past papers</span><span className="muted small">{count('past_papers')}</span></Link>
        <Link to="/sort" className={`tile ${lib.toSort.length ? 'attention' : ''}`}><span className="tile-name">To sort</span><span className="muted small">{lib.toSort.length ? `${lib.toSort.length} need you` : 'All sorted'}</span></Link>
      </div>
    </>
  );
}

export function ScanBanner() {
  const { scanning } = useLibrary();
  if (!scanning) return null;
  const text =
    scanning.phase === 'listing'
      ? `Looking through ${scanning.folder ?? 'your folders'}… ${scanning.done} files`
      : scanning.phase === 'reading'
        ? `Recognising files… ${scanning.done} of ${scanning.total}`
        : scanning.phase === 'sorting'
          ? `Sorting new files… ${scanning.done} of ${scanning.total}`
          : scanning.phase === 'saving'
            ? 'Saving…'
            : scanning.phase === 'deep'
              ? `Reading first pages of unclear files… ${scanning.done} of ${scanning.total}`
              : 'Done';
  return (
    <div className="card banner">
      <span className="spinner" />
      <span className="small">{text}</span>
      {scanning.total > 0 && <Bar value={scanning.done} max={scanning.total} />}
    </div>
  );
}
