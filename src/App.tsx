import { useCallback, useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { DEFAULT_SETTINGS, getSettings, getTopics } from './lib/api';
import { applyTheme, initialTheme, type Theme } from './lib/theme';
import type { Settings, Topic } from './lib/types';
import { DataContext } from './context';
import { Icon, Loading } from './components/ui';
import { AuthPage } from './pages/AuthPage';
import { TodayPage } from './pages/TodayPage';
import { NotesPage } from './pages/NotesPage';
import { TopicPage } from './pages/TopicPage';
import { DocumentsPage, DocumentPage } from './pages/DocumentPages';
import { ImportPage } from './pages/ImportPage';
import { SearchPage } from './pages/SearchPage';
import { PracticePage } from './pages/PracticePage';
import { PlanPage } from './pages/PlanPage';
import { SettingsPage } from './pages/SettingsPage';

const NAV = [
  { to: '/', label: 'Today', icon: 'today' },
  { to: '/notes', label: 'Notes', icon: 'notes' },
  { to: '/practice', label: 'Practice', icon: 'practice' },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: '/import', label: 'Import', icon: 'import' },
];

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [theme, setTheme] = useState<Theme>(initialTheme());

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const reloadSettings = useCallback(async () => setSettings(await getSettings()), []);
  useEffect(() => {
    if (!session) return;
    getTopics().then(setTopics);
    reloadSettings().catch(() => undefined);
  }, [session, reloadSettings]);

  const toggleTheme = () => {
    const t = theme === 'dark' ? 'light' : 'dark';
    setTheme(t);
    applyTheme(t);
  };

  if (session === undefined) return <main><Loading /></main>;
  if (!session) return <AuthPage />;

  return (
    <DataContext.Provider value={{ topics, settings, reloadSettings, email: session.user.email ?? '' }}>
      <div className="app">
        <header className="topbar">
          <NavLink to="/" className="brand">
            <span className="brand-mark">T</span>Tayad
          </NavLink>
          <nav className="nav">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'}>
                {n.label}
              </NavLink>
            ))}
            <NavLink to="/plan">Plan</NavLink>
          </nav>
          <span className="spacer" />
          <button className="btn small" onClick={toggleTheme} aria-label="Switch theme" title="Switch theme">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <NavLink to="/settings" className="btn small" aria-label="Settings" title="Settings">
            <Icon name="settings" />
          </NavLink>
        </header>
        <main>
          {topics.length === 0 ? (
            <Loading />
          ) : (
            <Routes>
              <Route path="/" element={<TodayPage />} />
              <Route path="/notes" element={<NotesPage />} />
              <Route path="/topic/:id" element={<TopicPage />} />
              <Route path="/documents" element={<DocumentsPage />} />
              <Route path="/doc/:id" element={<DocumentPage />} />
              <Route path="/import" element={<ImportPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/practice" element={<PracticePage />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<p className="muted">Page not found.</p>} />
            </Routes>
          )}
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
    </DataContext.Provider>
  );
}
