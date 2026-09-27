"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { createClient, type ApiClient } from "@onito/api-client";

const STORAGE_KEY = "onito_publisher_auth_v1";
// Default: same-origin proxy path (the /backend-api/* route handler forwards
// to the backend at runtime — see src/app/backend-api/[...path]/route.ts).
// An explicit non-empty NEXT_PUBLIC_API_URL still overrides it, but no
// build-time value is required anymore. Note the || (not ??): an EMPTY string
// baked at build time must also fall back to the proxy, not yield base "".
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "/backend-api";

// Same normalization the api-client applies: an absolute base without /api gets
// it appended, a same-origin base (/backend-api) is used as-is.
const REFRESH_URL = (() => {
  const base = API_BASE_URL.trim().replace(/\/+$/, "");
  if (!base) return "/v1/auth/refresh";
  if (base.startsWith("/") || base.endsWith("/api")) return `${base}/v1/auth/refresh`;
  return `${base}/api/v1/auth/refresh`;
})();

export interface PublisherMe {
  user: { id: string; displayName?: string | null; phone?: string | null };
  roles: string[];
  permissions: string[];
  publisherId: string | null;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthContextValue {
  ready: boolean;
  isAuthenticated: boolean;
  me: PublisherMe | null;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => void;
  api: ApiClient;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredTokens(): Tokens | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<PublisherMe | null>(null);
  const tokensRef = useRef<Tokens | null>(null);

  const clearTokens = useCallback(() => {
    tokensRef.current = null;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // storage unavailable — in-memory state is already cleared
    }
    setMe(null);
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearTokens();
    router.replace("/login");
  }, [clearTokens, router]);

  /** Persist a rotated pair (memory first — the retry reads the ref). */
  const persistTokens = useCallback((tokens: Tokens) => {
    tokensRef.current = tokens;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
    } catch {
      // storage unavailable — the in-memory pair still covers this tab
    }
  }, []);

  /**
   * Access tokens last 15 minutes, refresh tokens 7 days. Without this the
   * first expired request would drop the session and throw away a perfectly
   * good refresh token. Plain fetch (not `api`) so a failing refresh cannot
   * recurse back into the 401 handler.
   */
  const refreshSession = useCallback(async () => {
    const current = tokensRef.current ?? readStoredTokens();
    if (!current?.refreshToken) return null;
    try {
      const res = await fetch(REFRESH_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!res.ok) return null;
      const body = await res.json().catch(() => null);
      const data = body?.data ?? body;
      if (!data?.accessToken || !data?.refreshToken) return null;
      return {
        accessToken: String(data.accessToken),
        refreshToken: String(data.refreshToken),
      };
    } catch {
      return null;
    }
  }, []);

  const api = useMemo(
    () =>
      createClient({
        baseUrl: API_BASE_URL,
        getAccessToken: () => tokensRef.current?.accessToken ?? null,
        onUnauthorized: handleUnauthorized,
        refreshSession,
        onSessionRefreshed: persistTokens,
      }),
    [handleUnauthorized, refreshSession, persistTokens]
  );

  // Restore session on first mount.
  useEffect(() => {
    const stored = readStoredTokens();
    if (!stored) {
      setReady(true);
      return;
    }
    tokensRef.current = stored;
    api.auth
      .me()
      .then((res) => {
        setMe(res as unknown as PublisherMe);
        setReady(true);
      })
      .catch(() => {
        clearTokens();
        setReady(true);
      });
  }, [api, clearTokens]);

  const login = useCallback(
    async (phone: string, password: string) => {
      const res = await api.auth.login({ phone, password });
      const tokens: Tokens = {
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      };
      tokensRef.current = tokens;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
      } catch {
        // storage unavailable — session lives in memory for this tab
      }
      const meRes = await api.auth.me();
      setMe(meRes as unknown as PublisherMe);
    },
    [api]
  );

  const logout = useCallback(() => {
    const refresh = tokensRef.current?.refreshToken;
    if (refresh) {
      void api.auth.logout({ refreshToken: refresh }).catch(() => {
        // best-effort revoke; local session clears regardless
      });
    }
    clearTokens();
    router.replace("/login");
  }, [api, clearTokens, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      isAuthenticated: Boolean(me),
      me,
      login,
      logout,
      api,
    }),
    [ready, me, login, logout, api]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
