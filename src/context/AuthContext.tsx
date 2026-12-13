import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, hasPendingBrowserAuthSession } from '../lib/supabase-config';
import type { CsrProfile, UserRole } from '../types/database.types';

interface AuthContextType {
  user: User | null;
  profile: CsrProfile | null;
  role: UserRole | null;
  isAdmin: boolean;
  isMember: boolean;
  loading: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error?: string; requiresVerification?: boolean; email?: string }>;
  resendVerification: (email: string) => Promise<{ error?: string }>;
  signOut: () => Promise<{ error?: string }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_ACTIVE_ROUTES = new Set(['/login', '/portal', '/admin']);
const ADMIN_EMAILS = ['nhesika.250219@aids.ritchennai.edu.in'];

let supabaseModulePromise: Promise<typeof import('../lib/supabase')> | null = null;
async function getSupabaseClient() {
  if (!supabaseModulePromise) {
    supabaseModulePromise = import('../lib/supabase');
  }
  return (await supabaseModulePromise).supabase;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const isAuthRoute = AUTH_ACTIVE_ROUTES.has(pathname);

  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<CsrProfile | null>(null);
  const [authActivated, setAuthActivated] = useState<boolean>(isAuthRoute && isSupabaseConfigured);
  // Only block protected/auth routes while verifying session; public SSG routes stay unblocked.
  const [loading, setLoading] = useState<boolean>(isAuthRoute && isSupabaseConfigured);
  const fetchProfileRef = useRef<((u: User | null) => Promise<CsrProfile | null>) | null>(null);

  const fetchProfile = useCallback(async (currentUser: User | null): Promise<CsrProfile | null> => {
    if (!currentUser || !isSupabaseConfigured) return null;

    try {
      const supabase = await getSupabaseClient();
      const { data, error } = await supabase
        .from('csr_profiles')
        .select('*')
        .eq('id', currentUser.id)
        .maybeSingle();

      if (error) {
        console.warn('Could not fetch user profile:', error.message);
        return null;
      }

      if (data) {
        return data as CsrProfile;
      }

      const newProfile: Partial<CsrProfile> = {
        id: currentUser.id,
        email: currentUser.email || '',
        full_name: currentUser.user_metadata?.full_name || currentUser.email?.split('@')[0] || 'Member',
        role: 'member',
      };

      const { data: inserted, error: insertError } = await supabase
        .from('csr_profiles')
        .insert([newProfile])
        .select()
        .single();

      if (insertError) {
        console.warn('Could not auto-create profile:', insertError.message);
        return null;
      }

      return inserted as CsrProfile;
    } catch (err) {
      console.error('Error fetching profile:', err);
      return null;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) {
      setProfile(null);
      return;
    }
    const prof = await fetchProfile(user);
    setProfile(prof);
  }, [user, fetchProfile]);

  fetchProfileRef.current = fetchProfile;

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    if (isAuthRoute || hasPendingBrowserAuthSession()) {
      setAuthActivated(true);
    }
  }, [isAuthRoute]);

  useEffect(() => {
    if (!isSupabaseConfigured || !authActivated) {
      if (!isSupabaseConfigured || !isAuthRoute) setLoading(false);
      return;
    }

    setLoading(true);
    let active = true;
    let unsubscribe: (() => void) | null = null;

    getSupabaseClient()
      .then(supabase => {
        if (!active) return;

        supabase.auth.getSession().then(({ data: { session } }) => {
          if (!active) return;
          const currentUser = session?.user ?? null;
          setUser(currentUser);
          if (currentUser) {
            fetchProfileRef.current?.(currentUser).then(p => {
              if (!active) return;
              setProfile(p ?? null);
              setLoading(false);
            });
          } else {
            setLoading(false);
          }
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
          if (!active) return;
          const currentUser = session?.user ?? null;
          setUser(currentUser);
          if (currentUser) {
            const p = await fetchProfileRef.current?.(currentUser);
            if (active) setProfile(p ?? null);
          } else {
            setProfile(null);
          }
          if (active) setLoading(false);
        });

        unsubscribe = () => subscription.unsubscribe();
      })
      .catch(err => {
        console.error('Failed to initialize Supabase auth:', err);
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [authActivated]);

  const signIn = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.' };
    }

    const supabase = await getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      if (error.message.toLowerCase().includes('email not confirmed')) {
        return { error: 'Email not verified yet. Please check your inbox or click "Resend Verification Email".' };
      }
      return { error: error.message };
    }
    return {};
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured yet. Add credentials to your .env file.' };
    }

    const supabase = await getSupabaseClient();
    const cleanEmail = email.trim();
    const redirectTo = `${window.location.origin}/login`;

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: fullName.trim(),
        },
        emailRedirectTo: redirectTo,
      },
    });

    if (error) {
      if (error.message.toLowerCase().includes('rate limit')) {
        return {
          error: 'Email rate limit reached for testing. Please wait a few minutes before trying again, or check your spam/junk folder for an earlier email.',
        };
      }
      return { error: error.message };
    }

    if (data.user && data.user.identities && data.user.identities.length === 0) {
      return {
        error: 'An account with this email address already exists. Please switch to Sign In or reset your password.',
      };
    }

    const requiresVerification = !data.session;

    return {
      requiresVerification,
      email: data.user?.email || cleanEmail,
    };
  };

  const resendVerification = async (email: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }

    const supabase = await getSupabaseClient();
    const cleanEmail = email.trim();
    const redirectTo = `${window.location.origin}/login`;

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: {
        emailRedirectTo: redirectTo,
      },
    });

    if (error) {
      if (error.message.toLowerCase().includes('rate limit')) {
        return { error: 'Too many requests. Please wait a minute before requesting another verification email.' };
      }
      return { error: error.message };
    }

    return {};
  };

  const signOut = async () => {
    if (!isSupabaseConfigured) return {};
    const supabase = await getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) return { error: error.message };
    setUser(null);
    setProfile(null);
    return {};
  };

  const role = profile?.role ?? null;
  const isAdmin = role === 'admin' || Boolean(user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase()));
  const isMember = Boolean(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        role,
        isAdmin,
        isMember,
        loading,
        isConfigured: isSupabaseConfigured,
        signIn,
        signUp,
        resendVerification,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
