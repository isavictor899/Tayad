import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLibrary } from '../library';
import { getClasses, getSettings, type Settings } from '../lib/api';
import { balance, MAIN, type Balance } from '../lib/insights';
import { readingLog } from '../lib/library';
import type { ClassRow } from '../lib/notify';
import { DAY_NAMES } from '../lib/timetable';
import { ContinueRow } from '../components/Files';
import { Bar, Icon } from '../components/ui';
import './HomePage.css';
import { get, set } from 'idb-keyval';

const HOME_CACHE = 'tayad-home';
interface HomeCache {
  log: Awaited<ReturnType<typeof readingLog>>;
  classes: ClassRow[];
  settings: Settings;
}

export function HomePage() {
  const lib = useLibrary();
  const nav = useNavigate();
  const [bal, setBal] = useState<Balance | null>(null);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    let alive = true;
    get(HOME_CACHE)
      .then((c: HomeCache | undefined) => {
        if (!c || !alive) return;
        setBal(balance(c.log, new Date(), 28));
        setClasses(c.classes);
        setSettings(c.settings);
      })
      .catch(() => {});
    Promise.all([readingLog(28), getClasses(), getSettings()])
      .then(([log, cls, st]) => {
        if (!alive) return;
        setBal(balance(log, new Date(), 28));
        setClasses(cls);
        setSettings(st);
        void set(HOME_CACHE, { log, classes: cls, settings: st }).catch(() => {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [lib.progress]);

  const now = new Date();
  const day = now.getDay();
  const showTomorrow = now.getHours() >= 17;
  const scheduleDay = showTomorrow ? (day + 1) % 7 : day;
  const dayClasses = classes.filter((c) => c.day === scheduleDay).sort((a, b) => a.starts.localeCompare(b.starts));
  const daysLeft = settings?.exam_date ? Math.ceil((new Date(settings.exam_date).getTime() - now.getTime()) / 86400e3) : null;
  const totalFiles = lib.files.filter((f) => f.section !== 'skip').length;
  const hours = bal ? bal.total / 3600 : 0;
  const hasRecent = [...lib.progress.values()].some((p) => p.status !== 'done' && lib.byId.get(p.file_id)?.section !== 'skip');
  const dateLabel = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const visibleShelves = useMemo(() => [
    { name: 'Notes', to: '/notes', icon: 'notes', section: 'notes' as const, detail: 'By rotation and unit', tone: 'green' },
    { name: 'Clinicals', to: '/clinicals', icon: 'clinicals', section: 'clinicals' as const, detail: 'OSCEs, clerking and protocols', tone: 'violet' },
    { name: 'Past papers', to: '/papers', icon: 'papers', section: 'past_papers' as const, detail: 'CATs, exams and MCQs', tone: 'amber' },
  ].filter((s) => (s.name + ' ' + s.detail).toLowerCase().includes(query.toLowerCase())), [query]);

  return (
    <div className="tayad-home">
      <div className="td-welcome">
        <div>
          <div className="td-kicker">{dateLabel}</div>
          <h1 className="td-title">{daysLeft !== null && daysLeft > 0 ? daysLeft + ' days to your exams' : 'Good to see you.'}</h1>
          <p className="td-subtitle">Your study library, ready when you are.</p>
        </div>
        <form className="td-search" onSubmit={(e) => { e.preventDefault(); nav('/search?q=' + encodeURIComponent(query)); }}>
          <Icon name="search" size={17} />
          <input aria-label="Search your library" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your library" />
          {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>×</button>}
        </form>
      </div>

      {lib.hasFolders === false && <Link to="/folders" className="td-connect">
        <span className="td-connect-icon"><Icon name="folder" size={19} /></span>
        <span><strong>Connect your notes folder</strong><small>Tayad sorts your files into notes, clinicals and past papers. Files stay on your device.</small></span>
        <Icon name="chevron" size={16} />
      </Link>}
      {lib.scanning && <div className="td-scan"><ScanBanner /></div>}

      <section className="td-stats" aria-label="Study overview">
        <article className="td-stat-card"><span className="td-stat-icon"><Icon name="folder" size={18} /></span><span><small>In your library</small><strong>{totalFiles}</strong><em>{totalFiles === 1 ? 'file' : 'files'} organised</em></span></article>
        <article className="td-stat-card"><span className="td-stat-icon"><Icon name="schedule" size={18} /></span><span><small>Reading · 28 days</small><strong>{hours.toFixed(1)} h</strong><em>across your rotations</em></span></article>
        <Link to="/sort" className={'td-stat-card td-stat-link' + (lib.toSort.length ? ' td-stat-attention' : '')}><span className="td-stat-icon"><Icon name="sort" size={18} /></span><span><small>To sort</small><strong>{lib.toSort.length}</strong><em>{lib.toSort.length ? 'files need a quick look' : 'everything is in place'}</em></span><Icon name="chevron" size={15} /></Link>
      </section>

      <section className="td-section td-reading">
        <div className="td-section-heading"><div><h2>Pick up where you left off</h2><p>Your recent reading, right where you stopped</p></div><Link to="/search">Find a file <Icon name="chevron" size={14} /></Link></div>
        <ContinueRow />
        {!hasRecent && <div className="td-empty-reading"><span className="td-empty-mark"><Icon name="book" size={19} /></span><span><strong>Your reading will show up here</strong><small>Open a file in Tayad and your page position will be saved automatically.</small></span><Link to="/notes">Browse notes <Icon name="chevron" size={14} /></Link></div>}
      </section>

      <div className="td-content-grid">
        <section className="td-section">
          <div className="td-section-heading"><div><h2>Your shelves</h2><p>Everything sorted into the right place</p></div><Link to="/notes">View library <Icon name="chevron" size={14} /></Link></div>
          <div className="td-shelves">
            {visibleShelves.map((s) => {
              const count = lib.files.filter((f) => f.section === s.section).length;
              return <Link to={s.to} className={'td-shelf td-tone-' + s.tone} key={s.name}>
                <span className="td-shelf-icon"><Icon name={s.icon} size={19} /></span>
                <span className="td-shelf-title">{s.name}<Icon name="chevron" size={15} /></span>
                <span className="td-shelf-detail">{count} {count === 1 ? 'file' : 'files'} · {s.detail}</span>
              </Link>;
            })}
            <Link to="/sort" className="td-shelf td-shelf-sort">
              <span className="td-shelf-icon"><Icon name="sort" size={19} /></span>
              <span className="td-shelf-title">To sort<Icon name="chevron" size={15} /></span>
              <span className="td-shelf-detail">{lib.toSort.length ? lib.toSort.length + ' need your attention' : 'All caught up'}</span>
            </Link>
          </div>
        </section>

        <aside className="td-side-column">
          <section className="td-panel">
            <div className="td-panel-heading"><div><h2>{showTomorrow ? 'Tomorrow' : 'Today'} · {DAY_NAMES[scheduleDay]}</h2><p>{dayClasses.length ? dayClasses.length + ' planned session' + (dayClasses.length === 1 ? '' : 's') : 'Your study schedule'}</p></div><Link to="/schedule" aria-label="Open timetable"><Icon name="calendar" size={17} /></Link></div>
            {dayClasses.length ? <ol className="td-timeline">{dayClasses.map((c, i) => <li key={c.id}>
              <time>{c.starts}</time><span className={'td-time-dot td-dot-' + (i % 3)} />
              <span className="td-class-copy"><strong>{c.title}</strong><small>{[c.ends, c.venue, c.lecturer].filter(Boolean).join(' · ')}</small></span>
            </li>)}</ol> : <p className="td-no-classes">{classes.length ? 'No classes planned for this day.' : 'Add your timetable to see classes and get a reminder the night before.'}</p>}
            <Link to="/schedule" className="td-panel-link">Open timetable <Icon name="chevron" size={14} /></Link>
          </section>

          <section className="td-balance">
            <div className="td-balance-heading"><span><small>Reading balance · 28 days</small><strong>Keep every rotation moving</strong></span><Icon name="edit" size={19} /></div>
            {bal && bal.total > 0 ? <div className="td-balance-rows">{bal.perRotation.filter((r) => (MAIN as readonly string[]).includes(r.id) || r.seconds > 0).map((r) => {
              const max = Math.max(...bal.perRotation.map((x) => x.seconds), 1);
              const time = r.seconds >= 3600 ? (r.seconds / 3600).toFixed(1) + ' h' : r.seconds > 0 && r.seconds < 60 ? '<1 min' : Math.round(r.seconds / 60) + ' min';
              return <div className="td-balance-row" key={r.id}><span>{r.name}</span><Bar value={r.seconds} max={max} /><small>{time}</small></div>;
            })}</div> : null}
            {bal && bal.total > 0 && bal.notes.length > 0 && <ul className="td-insights">{bal.notes.map((n, i) => <li key={i} className={'td-insight td-insight-' + n.kind}>{n.text}</li>)}</ul>}
            {bal && bal.total > 0 ? null : <p className="td-balance-empty">Read in Tayad and your balance will show which rotations are getting your time.</p>}
            <Link to="/notes" className="td-balance-link">Explore your notes <Icon name="chevron" size={14} /></Link>
          </section>
        </aside>
      </div>
      <footer className="td-footer"><span>Made for the long road to becoming a doctor.</span><span>Your files stay on your device.</span></footer>
    </div>
  );
}

export function ScanBanner() {
  const { scanning } = useLibrary();
  if (!scanning) return null;
  const text = scanning.phase === 'listing' ? 'Looking through ' + (scanning.folder ?? 'your folders') + '… ' + scanning.done + ' files'
    : scanning.phase === 'reading' ? 'Recognising files… ' + scanning.done + ' of ' + scanning.total
    : scanning.phase === 'sorting' ? 'Sorting new files… ' + scanning.done + ' of ' + scanning.total
    : scanning.phase === 'saving' ? 'Saving…'
    : scanning.phase === 'deep' ? 'Reading first pages of unclear files… ' + scanning.done + ' of ' + scanning.total : 'Done';
  return <div className="card banner"><span className="spinner" /><span className="small">{text}</span>{scanning.total > 0 && <Bar value={scanning.done} max={scanning.total} />}</div>;
}
