/**
 * Zero-dependency Supabase environment check.
 * Kept separate from `@supabase/supabase-js` so static SSG routes do not pull the
 * 224 kB Supabase SDK into the initial root bundle just to inspect configuration state.
 */
type RuntimeEnv = {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
};

const runtimeEnv: RuntimeEnv | undefined =
  typeof window !== 'undefined'
    ? (window as unknown as { __CSR_ENV__?: RuntimeEnv }).__CSR_ENV__
    : undefined;

export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || runtimeEnv?.VITE_SUPABASE_URL || '').trim();
export const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || runtimeEnv?.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  supabaseUrl.startsWith('https://') &&
  !supabaseUrl.includes('your-project') &&
  !supabaseAnonKey.includes('your-anon-key')
);

/**
 * Returns true if the browser currently holds a persisted Supabase auth token or
 * an OAuth/verification callback hash, indicating AuthProvider should load the SDK.
 */
export function hasPendingBrowserAuthSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const hash = window.location.hash || '';
    if (hash.includes('access_token=') || hash.includes('type=signup') || hash.includes('error_code=')) {
      return true;
    }
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        return true;
      }
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
  return false;
}
