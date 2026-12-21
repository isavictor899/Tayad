import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSettings, saveSettings } from '../lib/api';
import { supabase } from '../lib/supabase';
import { applyTheme, initialTheme, type Theme } from '../lib/theme';
import { Head, Icon } from '../components/ui';

export function SettingsPage({ email }: { email: string }) {
  const [exam, setExam] = useState('');
  const [saved, setSaved] = useState(false);
  const [theme, setTheme] = useState<Theme>(initialTheme());
  useEffect(() => {
    getSettings().then((s) => setExam(s.exam_date ?? ''));
  }, []);
  return (
    <>
      <Head eyebrow="Settings" title="Tayad" sub={email} />
      <div className="card stack">
        <label className="field">
          Exam date (for the countdown)
          <input type="date" value={exam} onChange={(e) => setExam(e.target.value)} />
        </label>
        <button className="btn primary" onClick={async () => (await saveSettings({ exam_date: exam || null }), setSaved(true), setTimeout(() => setSaved(false), 1500))}>
          {saved ? 'Saved ✓' : 'Save'}
        </button>
      </div>
      <h2>Look</h2>
      <div className="chips">
        {(['dark', 'light'] as const).map((t) => (
          <button key={t} className={theme === t ? 'on' : ''} onClick={() => (setTheme(t), applyTheme(t))}>
            {t === 'dark' ? 'Dark' : 'Light'}
          </button>
        ))}
      </div>
      <h2>More</h2>
      <div className="stack">
        <Link to="/folders" className="card folder-row"><Icon name="folder" /> <span style={{ flex: 1 }}>Folders and devices</span><Icon name="chevron" size={16} /></Link>
        <Link to="/schedule" className="card folder-row"><Icon name="bell" /> <span style={{ flex: 1 }}>Reading times and timetable</span><Icon name="chevron" size={16} /></Link>
        <Link to="/sort" className="card folder-row"><Icon name="sort" /> <span style={{ flex: 1 }}>To sort and hidden files</span><Icon name="chevron" size={16} /></Link>
      </div>
      <h2>Account</h2>
      <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </>
  );
}
