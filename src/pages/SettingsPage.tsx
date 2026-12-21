import { useEffect, useState } from 'react';
import { useData } from '../context';
import { saveSettings } from '../lib/api';
import { aiAvailable, resetAiCheck } from '../lib/ai';
import { supabase } from '../lib/supabase';
import { ROTATIONS, rotationName, type Rotation } from '../lib/types';
import { ErrorNote, Head } from '../components/ui';

export function SettingsPage() {
  const { settings, reloadSettings, email } = useData();
  const defaultExam = () => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  };
  const [exam, setExam] = useState(settings.exam_date ?? defaultExam());
  const [daily, setDaily] = useState(settings.daily_new_cards);
  const [order, setOrder] = useState<Rotation[]>(settings.rotation_order);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [ai, setAi] = useState<boolean | null>(null);

  useEffect(() => {
    aiAvailable().then(setAi);
  }, []);
  // Settings can arrive after the first paint; show the saved values once they do.
  useEffect(() => {
    if (settings.exam_date) setExam(settings.exam_date);
    setDaily(settings.daily_new_cards);
    setOrder(settings.rotation_order);
  }, [settings]);

  const move = (i: number, d: -1 | 1) => {
    const next = [...order];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setOrder(next);
  };
  const save = async () => {
    try {
      await saveSettings({ exam_date: exam, daily_new_cards: daily, rotation_order: order });
      await reloadSettings();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <>
      <Head eyebrow="Settings" title="Your setup" sub={email} />
      <div className="card stack">
        <label className="field">
          Exam date
          <input type="date" value={exam} onChange={(e) => setExam(e.target.value)} />
        </label>
        <label className="field">
          New questions per session
          <input type="number" min={0} max={200} value={daily} onChange={(e) => setDaily(Number(e.target.value))} />
        </label>
        <div className="field">
          Rotation order for your plan
          <div className="stack">
            {order.map((r, i) => (
              <div key={r} className="list-item" style={{ padding: '8px 12px' }}>
                <strong style={{ flex: 1 }}>{i + 1}. {ROTATIONS.find((x) => x.id === r)?.name ?? rotationName(r)}</strong>
                <button className="btn small" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button className="btn small" disabled={i === order.length - 1} onClick={() => move(i, 1)}>↓</button>
              </div>
            ))}
          </div>
        </div>
        <button className="btn primary" onClick={save}>{saved ? 'Saved ✓' : 'Save'}</button>
        <ErrorNote error={error} />
      </div>

      <h2>Free AI helper</h2>
      <div className="card stack">
        <div>
          Status:{' '}
          <strong>{ai === null ? 'checking…' : ai ? 'Ready ✓' : 'Not set up'}</strong>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Reads scans and photos, and drafts questions from your notes using Google Gemini's free tier. Everything else in Tayad works without it.
          On the free tier Google may use what you send to improve its products, so never include patient names or identifiable details.
        </p>
        {!ai && (
          <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Get a free API key at aistudio.google.com → “Get API key”.</li>
            <li>In Supabase, open the kanyagia project → Edge Functions → Secrets.</li>
            <li>Add a secret named <code>GEMINI_API_KEY</code> with your key.</li>
          </ol>
        )}
        <button className="btn small" onClick={() => (resetAiCheck(), setAi(null), aiAvailable().then(setAi))}>Check again</button>
      </div>

      <h2>Account</h2>
      <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </>
  );
}
