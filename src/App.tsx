import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { supabase } from './lib/supabase';
import { isApp, styleSystemBars } from './lib/native';
import { haptic } from './lib/haptic';
import { forgetWidget, sendWidgetReading, widgetRoute } from './lib/widget';
import { LibraryProvider, useLibrary } from './library';
import { ToastHost } from './components/Toast';
import { Icon, Loading } from './components/ui';
import type { IconName } from './components/icons';
import { AuthPage } from './pages/AuthPage';
import { HomePage } from './pages/HomePage';
const shelf = () => import('./pages/ShelfPages');
const NotesPage = lazy(() => shelf().then((m) => ({ default: m.NotesPage })));
const UnitPage = lazy(() => shelf().then((m) => ({ default: m.UnitPage })));
const ClinicalsPage = lazy(() => shelf().then((m) => ({ default: m.ClinicalsPage })));
const PapersPage = lazy(() => shelf().then((m) => ({ default: m.PapersPage })));
const SortPage = lazy(() => shelf().then((m) => ({ default: m.SortPage })));
const SearchPage = lazy(() => shelf().then((m) => ({ default: m.SearchPage })));
const ReaderPage = lazy(() => import('./pages/ReaderPage').then((m) => ({ default: m.ReaderPage })));
const FoldersPage = lazy(() => import('./pages/FoldersPage').then((m) => ({ default: m.FoldersPage })));
const SchedulePage = lazy(() => import('./pages/SchedulePage').then((m) => ({ default: m.SchedulePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const NAV: { to: string; label: string; icon: IconName; also?: RegExp }[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/notes', label: 'Notes', icon: 'notes', also: /^\/(unit|sort)/ },
  { to: '/clinicals', label: 'Clinicals', icon: 'clinicals' },
  { to: '/papers', label: 'Papers', icon: 'papers' },
  { to: '/schedule', label: 'Schedule', icon: 'schedule' },
];

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === 'SIGNED_OUT') forgetWidget();
      setSession(s);
    });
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
    <LibraryProvider key={session.user.id} userId={session.user.id}>
      <Shell email={session.user.email ?? ''} />
    </LibraryProvider>
  );
}

/** The address Tayad was started with is acted on once. */
let launched = false;

function Shell({ email }: { email: string }) {
  const lib = useLibrary();
  const loc = useLocation();
  const nav = useNavigate();
  useScrollMemory();

  // Fetch the other screens quietly once Home is up, so tapping one never waits.
  useEffect(() => {
    const t = window.setTimeout(() => void Promise.all([shelf(), import('./pages/ReaderPage'), import('./pages/SchedulePage')]).catch(() => {}), 1500);
    return () => window.clearTimeout(t);
  }, []);

  // Tapping a reminder opens the right screen.
  useEffect(() => {
    if (!isApp) return;
    const sub = LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
      const route = (a.notification.extra as { route?: string } | undefined)?.route;
      if (route) nav(route);
    });
    return () => void sub.then((s) => s.remove());
  }, [nav]);

  // The home screen widget: keep it on the file you're reading, and open what it's tapped for
  // (once the library is up, so the reader starts on your saved page).
  useEffect(() => {
    if (lib.loaded) sendWidgetReading(lib);
  }, [lib]);
  useEffect(() => {
    if (!isApp || !lib.loaded) return;
    const open = (url: string | undefined) => {
      const route = widgetRoute(url);
      if (route && route !== window.location.pathname) nav(route);
    };
    if (!launched) {
      launched = true;
      void CapApp.getLaunchUrl().then((r) => open(r?.url));
    }
    const sub = CapApp.addListener('appUrlOpen', ({ url }) => open(url));
    return () => void sub.then((s) => s.remove());
  }, [nav, lib.loaded]);

  // Coming back to the app: look for new files (e.g. a book just sent with X Beam).
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && lib.indexed && void lib.rescan();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [lib]);

  // Home and unit pages open on a block of colour that runs up behind the top bar and the clock.
  const colour = lib.loaded && /^\/($|unit\/)/.test(loc.pathname);
  const [over, setOver] = useState(colour);
  useLayoutEffect(() => {
    const check = () => {
      const block = colour ? document.querySelector('.hero, .band') : null;
      const now = block ? block.getBoundingClientRect().bottom > 60 : colour;
      setOver(now);
      styleSystemBars(now ? 'light' : (document.documentElement.dataset.theme as 'dark' | 'light'));
    };
    check();
    // The page itself may arrive a moment later.
    const t = window.setTimeout(check, 60);
    window.addEventListener('scroll', check, { passive: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('scroll', check);
    };
  }, [colour, loc.pathname]);

  if (loc.pathname.startsWith('/read/')) {
    return (
      <Suspense fallback={<div className="viewer-loading">Opening…</div>}>
        <Routes>
          <Route path="/read/:id" element={<ReaderPage key={loc.pathname} />} />
        </Routes>
        <ToastHost />
      </Suspense>
    );
  }

  const home = loc.pathname === '/';
  const active = (n: (typeof NAV)[number]) => (n.to === '/' ? home : loc.pathname.startsWith(n.to) || !!n.also?.test(loc.pathname));

  return (
    <div className={`app ${colour ? 'has-colour' : ''} ${over ? 'over' : ''}`}>
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/brand.png" alt="" className="brand-mark" />
          Tayad
        </NavLink>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={active(n) ? 'active' : ''}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <span className="spacer" />
        <NavLink to="/search" className="icon-btn" aria-label="Search" title="Search">
          <Icon name="search" />
        </NavLink>
        <NavLink to="/settings" className="icon-btn" aria-label="Settings" title="Settings">
          <Icon name="settings" />
        </NavLink>
      </header>
      <main>
        {!lib.loaded ? (
          <Loading text="Opening your library…" />
        ) : (
          <Suspense fallback={null}>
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
          </Suspense>
        )}
        {lib.error ? <div className="page notice error">{lib.error instanceof Error ? lib.error.message : String(lib.error)}</div> : null}
      </main>
      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={active(n) ? 'active' : ''} onClick={haptic.tap} aria-label={n.label}>
            <Icon name={n.icon} filled={active(n)} size={23} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      <ToastHost />
    </div>
  );
}

/** New screens open at the top; going back returns to where you were in the list. */
function useScrollMemory() {
  const loc = useLocation();
  const kind = useNavigationType();
  useLayoutEffect(() => {
    if (loc.pathname.startsWith('/read/')) {
      if (kind !== 'POP') window.scrollTo(0, 0);
      return;
    }
    const y = kind === 'POP' ? (scrolls.get(loc.key) ?? 0) : kind === 'REPLACE' ? window.scrollY : 0;
    window.scrollTo(0, y);
    const save = () => scrolls.set(loc.key, window.scrollY);
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [loc.key]); // eslint-disable-line react-hooks/exhaustive-deps
}
const scrolls = new Map<string, number>();
