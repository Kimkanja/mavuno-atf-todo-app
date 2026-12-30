import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  getActiveSession,
  isSessionExpired,
  logout,
  subscribeToAuthChanges,
} from '../services/authService';
import { AuthContext } from './authContextValue';

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);
  const explicitSignOutRef = useRef(false);
  const hadSessionRef = useRef(false);

  useEffect(() => {
    let isMounted = true;

    async function hydrateSession() {
      try {
        const activeSession = await getActiveSession();
        if (!isMounted) {
          return;
        }
        setSession(activeSession);
        setUser(activeSession?.user ?? null);
        hadSessionRef.current = Boolean(activeSession);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void hydrateSession();

    const unsubscribe = subscribeToAuthChanges((event, nextSession) => {
      if (!isMounted) {
        return;
      }

      if (event === 'SIGNED_OUT') {
        const expiredUnexpectedly = hadSessionRef.current && !explicitSignOutRef.current;
        explicitSignOutRef.current = false;
        hadSessionRef.current = false;
        setSession(null);
        setUser(null);
        setIsLoading(false);
        if (expiredUnexpectedly) {
          setSessionExpiredNotice('Your session expired. Please log in again.');
        }
        return;
      }

      if (nextSession && !isSessionExpired(nextSession)) {
        hadSessionRef.current = true;
        explicitSignOutRef.current = false;
        setSession(nextSession);
        setUser(nextSession.user ?? null);
        setSessionExpiredNotice(null);
        setIsLoading(false);
        return;
      }

      if (hadSessionRef.current && (!nextSession || isSessionExpired(nextSession))) {
        hadSessionRef.current = false;
        setSession(null);
        setUser(null);
        setIsLoading(false);
        setSessionExpiredNotice('Your session expired. Please log in again.');
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Re-validate active session when the browser tab regains focus or visibility
  useEffect(() => {
    if (!session) {
      return;
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      if (isSessionExpired(session)) {
        void getActiveSession().then((refreshed) => {
          if (!refreshed) {
            setSession(null);
            setUser(null);
            hadSessionRef.current = false;
            setSessionExpiredNotice('Your session expired. Please log in again.');
          } else {
            setSession(refreshed);
            setUser(refreshed.user ?? null);
          }
        });
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [session]);

  const clearSessionExpiredNotice = useCallback(() => {
    setSessionExpiredNotice(null);
  }, []);

  const syncAuthSession = useCallback((nextSession: Session | null) => {
    if (nextSession && !isSessionExpired(nextSession)) {
      hadSessionRef.current = true;
      explicitSignOutRef.current = false;
      setSession(nextSession);
      setUser(nextSession.user ?? null);
      setSessionExpiredNotice(null);
      setIsLoading(false);
    } else {
      hadSessionRef.current = false;
      setSession(null);
      setUser(null);
    }
  }, []);

  const signOut = useCallback(async () => {
    explicitSignOutRef.current = true;
    try {
      await logout();
    } finally {
      hadSessionRef.current = false;
      setSession(null);
      setUser(null);
      setSessionExpiredNotice(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        sessionExpiredNotice,
        clearSessionExpiredNotice,
        syncAuthSession,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
