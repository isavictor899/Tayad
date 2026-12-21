import { beforeEach, describe, expect, it, vi } from 'vitest';

const setSession = vi.fn(async () => ({ error: null }));
const exchangeCodeForSession = vi.fn(async () => ({ error: null }));
vi.mock('../src/lib/supabase', () => ({ supabase: { auth: { setSession, exchangeCodeForSession } } }));
vi.mock('../src/lib/native', () => ({ isApp: true }));
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), getLaunchUrl: vi.fn() } }));
const notices: string[] = [];
(globalThis as { window?: unknown }).window = {
  dispatchEvent: (e: { detail: string }) => notices.push(e.detail),
  location: { origin: 'https://tayad.example' },
};
(globalThis as { CustomEvent?: unknown }).CustomEvent = class {
  constructor(public type: string, public init: { detail: string }) {}
  get detail() {
    return this.init.detail;
  }
};

const { handleAuthLink, authRedirect } = await import('../src/lib/authLinks');

describe('email links open the app', () => {
  beforeEach(() => {
    setSession.mockClear();
    exchangeCodeForSession.mockClear();
    notices.length = 0;
  });
  it('uses the app link for sign-up emails', () => expect(authRedirect()).toBe('ke.tayad.app://auth-callback'));
  it('signs in from tokens in the link', async () => {
    expect(await handleAuthLink('ke.tayad.app://auth-callback#access_token=a.b.c&refresh_token=r1&type=signup')).toBe(true);
    expect(setSession).toHaveBeenCalledWith({ access_token: 'a.b.c', refresh_token: 'r1' });
  });
  it('signs in from a code in the link', async () => {
    await handleAuthLink('ke.tayad.app://auth-callback?code=xyz');
    expect(exchangeCodeForSession).toHaveBeenCalledWith('xyz');
  });
  it('explains an expired link', async () => {
    await handleAuthLink('ke.tayad.app://auth-callback#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    expect(notices[0]).toMatch(/expired/);
    expect(setSession).not.toHaveBeenCalled();
  });
  it('ignores other links', async () => expect(await handleAuthLink('https://example.com')).toBe(false));
});
