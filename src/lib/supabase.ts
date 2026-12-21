import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import { TayadFiles } from './files/android';
import { isApp } from './native';

// Public values: safe in the app. Row-level security keeps each user's data private.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://dzihyiupaetdxqfdmzxz.supabase.co';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_zr4Z2Jvw_ln-sP-B4Ojnrg_LNiiwVN9';
/** supabase-js's own name for the saved sign-in. */
export const STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

/**
 * On the phone the sign-in lives in Android storage that the background sort can also use,
 * so sorting can carry on with the app closed without either side signing the other out.
 */
const phoneStorage: SupportedStorage = {
  async getItem(key) {
    const { value } = await TayadFiles.authGet({ key });
    if (value != null) return value;
    // Signed in before this version: move the sign-in across once.
    const old = localStorage.getItem(key);
    if (old) await TayadFiles.authSet({ key, value: old });
    return old;
  },
  async setItem(key, value) {
    await TayadFiles.authSet({ key, value });
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  async removeItem(key) {
    await TayadFiles.authRemove({ key });
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: STORAGE_KEY, ...(isApp ? { storage: phoneStorage } : {}) },
});
