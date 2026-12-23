"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { AuthSessionResponse, UserSummary } from "@praxis/contracts";
import { ApiError, fetchCurrentSession, logoutAccount } from "@/lib/api";

interface AuthContextValue {
  user: UserSummary | null;
  /** Held strictly in React state (never localStorage/sessionStorage). */
  csrfToken: string | null;
  isLoading: boolean;
  setSession: (session: AuthSessionResponse) => void;
  clearSession: () => void;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchCurrentSession({ signal: controller.signal })
      .then((session) => {
        setUser(session.user);
        setCsrfToken(session.csrf_token);
        setIsLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          setUser(null);
          setCsrfToken(null);
        }
        setIsLoading(false);
      });
    return () => controller.abort();
  }, [refreshTick]);

  const setSession = useCallback((session: AuthSessionResponse) => {
    setUser(session.user);
    setCsrfToken(session.csrf_token);
    setIsLoading(false);
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    setCsrfToken(null);
    setIsLoading(false);
  }, []);

  const signOut = useCallback(async () => {
    if (csrfToken) {
      try {
        await logoutAccount(csrfToken);
      } catch {
        // Clear local React state even if the session was already revoked/expired.
      }
    }
    setUser(null);
    setCsrfToken(null);
  }, [csrfToken]);

  const refreshSession = useCallback(async () => {
    setRefreshTick((t) => t + 1);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      csrfToken,
      isLoading,
      setSession,
      clearSession,
      signOut,
      refreshSession,
    }),
    [
      user,
      csrfToken,
      isLoading,
      setSession,
      clearSession,
      signOut,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
