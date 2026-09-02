'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User } from '../types';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface OtpRequestResult {
  devCode?: string;
  needsRegister: boolean;
  message?: string;
}

interface AuthContextType {
  user: User | null;
  tokens: AuthTokens | null;
  loading: boolean;
  login: (phone: string, password: string) => Promise<void>;
  register: (phone: string, password: string, displayName?: string) => Promise<void>;
  requestOtp: (phone: string) => Promise<OtpRequestResult>;
  loginWithOtp: (phone: string, otp: string) => Promise<void>;
  registerWithOtp: (phone: string, otp: string, displayName?: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

const STORAGE_KEY = 'onito_auth_tokens';

function loadTokens(): AuthTokens | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveTokens(tokens: AuthTokens | null) {
  if (typeof window === 'undefined') return;
  if (tokens) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

/** Map backend /v1/me response to the store's User type. */
async function loadCustomerAddresses(token: string): Promise<User['addresses']> {
  try {
    const response = await fetch('/api/me/addresses', { headers: { Authorization: `Bearer ${token}` } });
    const result = await response.json();
    return result.success && Array.isArray(result.data) ? result.data : [];
  } catch { return []; }
}

function mapBackendUser(data: {
  user: { id: string; phone: string; displayName: string; username?: string; email?: string; status?: string; createdAt?: string; customer?: { id?: string; totalOrders?: number; totalSpentToman?: number } };
  roles: string[];
}): User {
  return {
    id: data.user.id,
    phone: data.user.phone,
    displayName: data.user.displayName,
    username: data.user.username || `user_${data.user.phone.slice(-4)}`,
    email: data.user.email,
    role: data.roles.includes('admin') ? 'admin' : data.roles.includes('publisher') ? 'vendor' : 'user',
    addresses: [],
    wallet: undefined,
    createdAt: data.user.createdAt || new Date().toISOString(),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [tokens, setTokens] = useState<AuthTokens | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore tokens from localStorage on mount
  useEffect(() => {
    const saved = loadTokens();
    if (saved) {
      setTokens(saved);
      // Fetch user info
      fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${saved.accessToken}` },
      })
        .then((r) => r.json())
        .then(async (res) => {
          if (res.success && res.data) {
            const mapped = mapBackendUser(res.data);
            mapped.addresses = await loadCustomerAddresses(saved.accessToken);
            setUser(mapped);
          }
        })
        .catch(() => {
          // Token expired or invalid — clear
          setTokens(null);
          saveTokens(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (phone: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password }),
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'ورود ناموفق بود');
    }

    const newTokens: AuthTokens = {
      accessToken: data.data.accessToken,
      refreshToken: data.data.refreshToken,
      expiresIn: data.data.expiresIn,
    };
    setTokens(newTokens);
    saveTokens(newTokens);

    // Fetch user profile
    const meRes = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${newTokens.accessToken}` },
    });
    const meData = await meRes.json();
    if (meData.success && meData.data) {
      const mapped = mapBackendUser(meData.data);
      mapped.addresses = await loadCustomerAddresses(newTokens.accessToken);
      setUser(mapped);
    }
  }, []);

  const register = useCallback(async (phone: string, password: string, displayName?: string) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password, displayName }),
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'ثبت‌نام ناموفق بود');
    }

    const newTokens: AuthTokens = {
      accessToken: data.data.accessToken,
      refreshToken: data.data.refreshToken,
      expiresIn: data.data.expiresIn,
    };
    setTokens(newTokens);
    saveTokens(newTokens);

    // Fetch user profile
    const meRes = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${newTokens.accessToken}` },
    });
    const meData = await meRes.json();
    if (meData.success && meData.data) {
      const mapped = mapBackendUser(meData.data);
      mapped.addresses = await loadCustomerAddresses(newTokens.accessToken);
      setUser(mapped);
    }
  }, []);

  /** Request an OTP for the given phone. Backend auto-detects register vs login. */
  const requestOtp = useCallback(async (phone: string): Promise<OtpRequestResult> => {
    const res = await fetch('/api/auth/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, purpose: 'login' }),
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'ارسال کد تایید ناموفق بود');
    }
    return {
      devCode: data.devCode,
      needsRegister: !!data.needsRegister,
      message: data.message,
    };
  }, []);

  /** Authenticate a returning customer with phone + OTP. */
  const loginWithOtp = useCallback(async (phone: string, otp: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, otp }),
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'ورود ناموفق بود');
    }

    const newTokens: AuthTokens = {
      accessToken: data.data.accessToken,
      refreshToken: data.data.refreshToken,
      expiresIn: data.data.expiresIn,
    };
    setTokens(newTokens);
    saveTokens(newTokens);

    const meRes = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${newTokens.accessToken}` },
    });
    const meData = await meRes.json();
    if (meData.success && meData.data) {
      const mapped = mapBackendUser(meData.data);
      mapped.addresses = await loadCustomerAddresses(newTokens.accessToken);
      setUser(mapped);
    }
  }, []);

  /** Register a new customer with phone + OTP (no password needed). */
  const registerWithOtp = useCallback(async (phone: string, otp: string, displayName?: string) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, otp, displayName }),
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'ثبت‌نام ناموفق بود');
    }

    const newTokens: AuthTokens = {
      accessToken: data.data.accessToken,
      refreshToken: data.data.refreshToken,
      expiresIn: data.data.expiresIn,
    };
    setTokens(newTokens);
    saveTokens(newTokens);

    const meRes = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${newTokens.accessToken}` },
    });
    const meData = await meRes.json();
    if (meData.success && meData.data) {
      const mapped = mapBackendUser(meData.data);
      mapped.addresses = await loadCustomerAddresses(newTokens.accessToken);
      setUser(mapped);
    }
  }, []);

  const logout = useCallback(() => {
    // Fire-and-forget: revoke the refresh token server-side (no proxy route
    // needed — the backend still rotates it on the next refresh attempt).
    if (tokens?.refreshToken) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      }).catch(() => {});
    }
    setUser(null);
    setTokens(null);
    saveTokens(null);
  }, [tokens]);

  return (
    <AuthContext.Provider
      value={{
        user,
        tokens,
        loading,
        login,
        register,
        requestOtp,
        loginWithOtp,
        registerWithOtp,
        logout,
        isAuthenticated: !!user && !!tokens,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
