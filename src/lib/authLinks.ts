import { App } from '@capacitor/app';
import { isApp } from './native';
import { supabase } from './supabase';

/** Where Supabase sends people after they tap the link in a sign-up email. On Android this opens Tayad. */
export const APP_AUTH_REDIRECT = 'ke.tayad.app://auth-callback';
export const authRedirect = () => (isApp ? APP_AUTH_REDIRECT : window.location.origin);

/** Messages from an email link that the sign-in screen should show (for example an expired link). */
export const AUTH_NOTICE = 'tayad-auth-notice';
const notify = (message: string) => window.dispatchEvent(new CustomEvent(AUTH_NOTICE, { detail: message }));

/** Signs the person in from an email link's address. Returns true if the address was one of ours. */
export async function handleAuthLink(url: string): Promise<boolean> {
  if (!url.startsWith(APP_AUTH_REDIRECT)) return false;
  const u = new URL(url.replace(APP_AUTH_REDIRECT, 'https://tayad.local/auth-callback'));
  const params = new URLSearchParams(u.hash.slice(1));
  u.searchParams.forEach((v, k) => params.set(k, v));

  const error = params.get('error_description') ?? params.get('error');
  if (error) {
    notify(/expired|invalid/i.test(error) ? 'That email link has expired. Sign in below and tap “Resend email”.' : error.replace(/\+/g, ' '));
    return true;
  }
  const code = params.get('code');
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  const res = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : access_token && refresh_token
      ? await supabase.auth.setSession({ access_token, refresh_token })
      : null;
  if (!res) notify('Your email is confirmed. Sign in below.');
  else if (res.error) notify(`Could not finish signing in: ${res.error.message}. Your email is confirmed, so sign in below.`);
  return true;
}

/** In the Android app, catch email links whether Tayad was closed or already open. */
export function listenForAuthLinks() {
  if (!isApp) return;
  App.addListener('appUrlOpen', ({ url }) => void handleAuthLink(url));
  App.getLaunchUrl().then((r) => {
    if (r?.url) void handleAuthLink(r.url);
  });
}
