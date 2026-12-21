import { isApp } from '../lib/native';
import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export function AuthPage() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: isApp ? undefined : { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (res.error) return setMsg(res.error.message);
    if (mode === 'up' && !res.data.session) setMsg(isApp ? 'Check your email and tap the link to confirm, then come back here and sign in.' : 'Check your email to confirm your account, then sign in.');
  };

  return (
    <main style={{ maxWidth: 420, paddingTop: '12vh' }}>
      <div className="brand" style={{ marginBottom: 26 }}>
        <span className="brand-mark">T</span>Tayad
      </div>
      <div className="eyebrow">Final year clinical exams</div>
      <h1 className="title">{mode === 'in' ? 'Welcome back' : 'Create your account'}</h1>
      <p className="muted">Your notes, questions and 12-month plan for IMed, Paeds, RH and Surgery OSCEs.</p>
      <form className="card stack" onSubmit={submit} style={{ marginTop: 20 }}>
        <label className="field">
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          />
        </label>
        {msg && <div className="notice">{msg}</div>}
        <button className="btn primary block" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <p style={{ textAlign: 'center' }}>
        <button className="btn small" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'New here? Create an account' : 'I already have an account'}
        </button>
      </p>
    </main>
  );
}
