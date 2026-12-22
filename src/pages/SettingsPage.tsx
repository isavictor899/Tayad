import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSettings, saveSettings } from '../lib/api';
import { supabase } from '../lib/supabase';
import { applyTheme, initialTheme, type Theme } from '../lib/theme';
import { toast, toastError } from '../components/Toast';
import { Head, Icon } from '../components/ui';

export function SettingsPage({ email }: { email: string }) {
  const [exam, setExam] = useState('');
  const [theme, setTheme] = useState<Theme>(initialTheme());
  useEffect(() => {
    getSettings().then((s) => setExam(s.exam_date ?? ''));
  }, []);
  const saveExam = async (v: string) => {
    setExam(v);
    try {
      await saveSettings({ exam_date: v || null });
      toast('Exam date saved');
    } catch (e) {
      toastError(e);
    }
  };
  return (
    <div className="page narrow">
      <Head title="Settings" sub={email} />
      <div className="set-list">
        <label>
          <span>
            <strong>Exam date</strong>
            <span className="file-facts">Home counts down to it</span>
          </span>
          <input type="date" value={exam} onChange={(e) => saveExam(e.target.value)} />
        </label>
        <div>
          <strong>Theme</strong>
          <span className="tabs-row">
            {(['dark', 'light'] as const).map((t) => (
              <button key={t} className={theme === t ? 'on' : ''} onClick={() => (setTheme(t), applyTheme(t))}>
                {t === 'dark' ? 'Dark' : 'Light'}
              </button>
            ))}
          </span>
        </div>
        <Link to="/folders"><strong>Folders and devices</strong><Icon name="chevron" size={18} /></Link>
        <Link to="/schedule"><strong>Reading times and timetable</strong><Icon name="chevron" size={18} /></Link>
        <Link to="/sort"><strong>Unsorted and hidden files</strong><Icon name="chevron" size={18} /></Link>
      </div>
      <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  );
}
