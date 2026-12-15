import { createClient } from '@supabase/supabase-js';

// Configuration from User
const SUPABASE_URL = 'https://rgncndmcugxxucbutumr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_xPWs8FtNppwrY-0BvwWBkg_Fv2LdZmQ';

// App uses custom cva_users table auth (not Supabase Auth sessions).
// Disabling persistSession / autoRefreshToken / detectSessionInUrl prevents
// @supabase/supabase-js v2.9x navigator.locks cross-tab lock contention that causes:
// "AbortError: signal is aborted without reason" when multiple tabs are open!
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: 'cva_noop_auth'
  }
});
