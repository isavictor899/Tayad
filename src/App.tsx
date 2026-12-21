import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { LocalNotifications } from '@capacitor/local-notifications';
import { supabase } from './lib/supabase';
import { isApp } from './lib/native';
import { applyTheme, initialTheme, type Theme } from './lib/theme';
import { LibraryProvider, useLibrary } from './library';
import { Icon, Loading } from './components/ui';
import { AuthPage } from './pages/AuthPage';
import { HomePage } from './pages/HomePage';
import { ClinicalsPage, NotesPage, PapersPage, SearchPage, SortPage, UnitPage } from './pages/ShelfPages';
import { ReaderPage } from './pages/ReaderPage';
import { FoldersPage } from './pages/FoldersPage';
import { SchedulePage } from './pages/SchedulePage';
import { SettingsPage } from './pages/SettingsPage';

const NAV = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/notes', label: 'Notes', icon: 'notes' },
  { to: '/clinicals', label: 'Clinicals', icon: 'clinicals' },
  { to: '/papers', label: 'Papers', icon: 'papers' },
  { to: '/schedule', label: 'Schedule', icon: 'schedule' },
];

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined)
    return (
      <main>
        <Loading />
      </main>
    );
  if (!session) return <AuthPage />;
  return (
    <LibraryProvider key={session.user.id}>
      <Shell email={session.user.email ?? ''} />
    </LibraryProvider>
  );
}

function Shell({ email }: { email: string }) {
  const lib = useLibrary();
  const loc = useLocation();
  const nav = useNavigate();
  const [theme, setTheme] = useState<Theme>(initialTheme());

  // Tapping a reminder opens the right screen.
  useEffect(() => {
    if (!isApp) return;
    const sub = LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
      const route = (a.notification.extra as { route?: string } | undefined)?.route;
      if (route) nav(route);
    });
    return () => void sub.then((s) => s.remove());
  }, [nav]);

  // Coming back to the app: look for new files (e.g. a book just sent with X Beam).
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && lib.indexed && void lib.rescan();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [lib]);

  if (loc.pathname.startsWith('/read/')) {
    return (
      <Routes>
        <Route path="/read/:id" element={<ReaderPage />} />
      </Routes>
    );
  }

  const toggleTheme = () => {
    const t = theme === 'dark' ? 'light' : 'dark';
    setTheme(t);
    applyTheme(t);
  };

  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/brand.png" alt="" className="brand-mark" />
          Tayad
        </NavLink>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <span className="spacer" />
        <NavLink to="/search" className="icon-btn" aria-label="Search" title="Search">
          <Icon name="search" />
        </NavLink>
        <NavLink to="/sort" className="icon-btn sort-btn" aria-label="To sort" title="To sort">
          <Icon name="sort" />
          {lib.toSort.length > 0 && <span className="dot">{lib.toSort.length > 99 ? '99+' : lib.toSort.length}</span>}
        </NavLink>
        <button className="icon-btn" onClick={toggleTheme} aria-label="Switch theme" title="Switch theme">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        <NavLink to="/settings" className="icon-btn" aria-label="Settings" title="Settings">
          <Icon name="settings" />
        </NavLink>
      </header>
      <main>
        {!lib.loaded ? (
          <Loading text="Opening your library…" />
        ) : (
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/unit/:id" element={<UnitPage />} />
            <Route path="/clinicals" element={<ClinicalsPage />} />
            <Route path="/papers" element={<PapersPage />} />
            <Route path="/sort" element={<SortPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/folders" element={<FoldersPage />} />
            <Route path="/schedule" element={<SchedulePage />} />
            <Route path="/settings" element={<SettingsPage email={email} />} />
            <Route path="*" element={<p className="muted">Page not found.</p>} />
          </Routes>
        )}
        {lib.error ? <div className="notice error" style={{ marginTop: 16 }}>{lib.error instanceof Error ? lib.error.message : String(lib.error)}</div> : null}
      </main>
      <nav className="bottombar">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}>
            <Icon name={n.icon} />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
