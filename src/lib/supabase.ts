import { createClient } from '@supabase/supabase-js';

// Public values: safe in the app. Row-level security keeps each user's data private.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://dzihyiupaetdxqfdmzxz.supabase.co';
const key = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_zr4Z2Jvw_ln-sP-B4Ojnrg_LNiiwVN9';

export const supabase = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
