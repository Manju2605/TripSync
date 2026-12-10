'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { Toaster, toast } from 'sonner';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { Profile } from '@/types/database';
import { COLOR_THEMES, type ColorThemeId } from '@/constants';
import type { User } from '@supabase/supabase-js';
import { AndroidRuntime } from '@/components/native/android-runtime';

export type SignOutScope = 'local' | 'global' | 'others';

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  colorTheme: ColorThemeId;
  setColorTheme: (theme: ColorThemeId) => void;
  refreshProfile: () => Promise<void>;
  signOut: (scope?: SignOutScope) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  configured: false,
  colorTheme: 'ocean',
  setColorTheme: () => {},
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [colorTheme, setColorThemeState] = useState<ColorThemeId>('ocean');
  const configured = isSupabaseConfigured();

  useEffect(() => {
    try {
      const saved = localStorage.getItem('tripsync_color_theme') as ColorThemeId | null;
      if (saved && COLOR_THEMES.some((t) => t.id === saved)) {
        setColorThemeState(saved);
        document.documentElement.dataset.colorTheme = saved;
      } else {
        setColorThemeState('ocean');
        document.documentElement.dataset.colorTheme = 'ocean';
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  const setColorTheme = useCallback((nextTheme: ColorThemeId) => {
    setColorThemeState(nextTheme);
    document.documentElement.dataset.colorTheme = nextTheme;
    try {
      localStorage.setItem('tripsync_color_theme', nextTheme);
    } catch {
      // Ignore storage error
    }
  }, []);

  const fetchProfile = useCallback(async (uid: string) => {
    const supabase = createClient();
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).single();
    if (data) setProfile(data as Profile);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user?.id) await fetchProfile(user.id);
  }, [user?.id, fetchProfile]);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();

    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      if (data.user) {
        fetchProfile(data.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        fetchProfile(nextUser.id);
      } else {
        setProfile(null);
      }
    });

    return () => subscription.unsubscribe();
  }, [configured, fetchProfile]);

  const signOut = async (scope: SignOutScope = 'local') => {
    if (!configured) return;
    const supabase = createClient();

    if (scope === 'others') {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) {
        toast.error(error.message || 'Could not sign out other devices.');
        throw error;
      }
      toast.success('Signed out of all other devices.');
      return;
    }

    const { error } = await supabase.auth.signOut({ scope });
    if (error && scope === 'global') {
      toast.error(error.message || 'Could not sign out all devices. Check your connection.');
      throw error;
    }

    setUser(null);
    setProfile(null);
    window.location.href = '/login';
  };

  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem>
      <AuthContext.Provider
        value={{
          user,
          profile,
          loading,
          configured,
          colorTheme,
          setColorTheme,
          refreshProfile,
          signOut,
        }}
      >
        {children}
        <AndroidRuntime />
        <Toaster richColors position="top-right" closeButton />
      </AuthContext.Provider>
    </NextThemesProvider>
  );
}
