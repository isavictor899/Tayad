import { isApp } from './native';
import { supabase } from './supabase';

const KEY = 'tayad-device';

function guessName() {
  if (isApp) return 'Phone';
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? 'Windows laptop' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux laptop' : 'Computer';
  return os;
}

/** This device's id in tayad_devices, created on first use. */
let pending: Promise<{ id: string; name: string }> | null = null;
export function thisDevice(): Promise<{ id: string; name: string }> {
  pending ??= register().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}

async function register(): Promise<{ id: string; name: string }> {
  let saved: { id: string; name: string; user: string } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    saved = null;
  }
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user.id;
  if (!user) throw new Error('Not signed in');
  if (saved && saved.user === user) {
    void supabase.from('tayad_devices').update({ last_seen: new Date().toISOString() }).eq('id', saved.id);
    return saved;
  }
  const name = guessName();
  const { data: row, error } = await supabase.from('tayad_devices').insert({ name, platform: isApp ? 'android' : 'web' }).select('id, name').single();
  if (error) throw error;
  const d = { id: row.id as string, name: row.name as string, user };
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* private mode */
  }
  return d;
}
