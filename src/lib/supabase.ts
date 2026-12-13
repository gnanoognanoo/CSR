import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabaseUrl, supabaseAnonKey } from './supabase-config';

export { isSupabaseConfigured };

const isBrowser = typeof window !== 'undefined';

// Fallback dummy URL/key to prevent createClient throwing during initialization if env vars are unset
const clientUrl = isSupabaseConfigured ? supabaseUrl : 'https://placeholder-csr-project.supabase.co';
const clientKey = isSupabaseConfigured ? supabaseAnonKey : 'placeholder-anon-key';

export const supabase: SupabaseClient = createClient(clientUrl, clientKey, {
  auth: {
    persistSession: isBrowser,
    autoRefreshToken: isBrowser,
    detectSessionInUrl: isBrowser,
  },
});
