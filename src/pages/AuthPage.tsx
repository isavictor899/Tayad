import { useEffect, useState, type FormEvent } from 'react';
import { AUTH_NOTICE, authRedirect } from '../lib/authLinks';
import { supabase } from '../lib/supabase';

export function AuthPage() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);

  useEffect(() => {
    const show = (e: Event) => setMsg((e as CustomEvent<string>).detail);
    window.addEventListener(AUTH_NOTICE, show);
    return () => window.removeEventListener(AUTH_NOTICE, show);
  }, []);

  const resend = async () => {
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: authRedirect() } });
    setBusy(false);
    setMsg(error ? error.message : 'Sent. Open the email on this phone and tap the link: it opens Tayad and signs you in.');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setUnconfirmed(false);
    const res =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: authRedirect() } });
    setBusy(false);
    if (res.error) {
      if (/not confirmed/i.test(res.error.message)) {
        setUnconfirmed(true);
        return setMsg('Your email is not confirmed yet. Tap “Resend email”, then tap the link in it.');
      }
      return setMsg(res.error.message);
    }
    if (mode === 'up' && !res.data.session) setMsg('Check your email and tap the link. It signs you straight in.');
  };

  return (
    <main style={{ maxWidth: 420, paddingTop: '12vh' }}>
      <div className="brand" style={{ marginBottom: 26 }}>
        <img src="/brand.png" alt="" className="brand-mark" />Tayad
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
        {unconfirmed && (
          <button type="button" className="btn block" disabled={busy || !email} onClick={resend}>
            Resend email
          </button>
        )}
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
