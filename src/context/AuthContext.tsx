'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User, UserAddress } from '../types';

/**
 * The fields a customer address is created/updated with — exactly the shape the
 * backend's `createCustomerAddressBodySchema` accepts (see shared-types).
 */
export interface AddressInput {
  title?: string;
  recipientName: string;
  phone: string;
  province: string;
  city: string;
  postalCode: string;
  fullAddress: string;
  isDefault?: boolean;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface OtpRequestResult {
  needsRegister: boolean;
  message?: string;
}

/** The fields the account itself owns — never the phone, never a shipping name. */
export interface ProfilePatch {
  displayName?: string;
  fullName?: string;
  email?: string;
}

interface AuthContextType {
  user: User | null;
  tokens: AuthTokens | null;
  loading: boolean;
  isDemo: boolean;
  loginDemo: () => void;
  login: (phone: string, password: string) => Promise<void>;
  register: (phone: string, password: string, displayName?: string) => Promise<void>;
  requestOtp: (phone: string) => Promise<OtpRequestResult>;
  loginWithOtp: (phone: string, otp: string) => Promise<void>;
  registerWithOtp: (phone: string, otp: string, displayName?: string) => Promise<void>;
  updateProfile: (patch: ProfilePatch) => Promise<void>;
  /**
   * Delivery addresses of the signed-in customer. They are read AND written
   * through the backend (`/api/me/addresses`) so the checkout can add one
   * without sending the customer off to the profile page first.
   */
  addAddress: (input: AddressInput) => Promise<UserAddress>;
  deleteAddress: (id: string) => Promise<void>;
  setDefaultAddress: (id: string) => Promise<void>;
  refreshAddresses: () => Promise<UserAddress[]>;
  /**
   * Rotate the access token with the stored refresh token.
   *
   * Access tokens live 15 minutes, so a customer who keeps the orders page open
   * longer than that gets 401s from every authenticated call (receipt uploads
   * included) until the page is reloaded. Callers retry once after this returns
   * true instead of showing a failure the server never made.
   */
  refreshSession: () => Promise<boolean>;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

const STORAGE_KEY = 'onito_auth_tokens';
const DEMO_STORAGE_KEY = 'onito_demo_session';
const DEMO_USER: User = {
  id: 'demo-customer', phone: '09000000000', displayName: 'کاربر آزمایشی',
  username: 'demo_customer', role: 'user', roles: [], permissions: [],
  addresses: [], createdAt: '2026-01-01T00:00:00.000Z',
};

function loadTokens(): AuthTokens | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Token changes are broadcast so session-dependent caches can invalidate
 * themselves. The installment-plan catalog is fetched from an authenticated
 * backend route, and the app shell requests it once on boot — without this
 * signal a customer who signed in later would keep seeing "cash only".
 */
export const AUTH_CHANGED_EVENT = 'onito:auth-changed';

function saveTokens(tokens: AuthTokens | null) {
  if (typeof window === 'undefined') return;
  if (tokens) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

/** Read the persisted access token outside React (see AUTH_CHANGED_EVENT). */
export function readStoredAccessToken(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthTokens).accessToken : undefined;
  } catch {
    return undefined;
  }
}

type BackendProfile = Parameters<typeof mapBackendUser>[0];

/** Exchange a refresh token for a fresh pair (the backend rotates + revokes it). */
async function exchangeTokens(refreshToken: string): Promise<AuthTokens | null> {
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const body = await res.json();
    const data = body?.data ?? body;
    if (!data?.accessToken || !data?.refreshToken) return null;
    return {
      accessToken: String(data.accessToken),
      refreshToken: String(data.refreshToken),
      expiresIn: Number(data.expiresIn) || 900,
    };
  } catch {
    return null;
  }
}

// The store and Tools serialize refreshes through the same cross-tab lock.
let refreshFlight: Promise<AuthTokens | null> | null = null;
async function rotateTokens(refreshToken: string): Promise<AuthTokens | null> {
  if (refreshFlight) return refreshFlight;
  const rotate = async () => {
    const current = loadTokens();
    if (!current) return null;
    if (current.refreshToken !== refreshToken) return current;
    const result = await exchangeTokens(current.refreshToken);
    if (loadTokens()?.refreshToken !== current.refreshToken) return null;
    if (result) saveTokens(result);
    return result;
  };
  refreshFlight = ('locks' in navigator ? navigator.locks.request('onito-auth-refresh', rotate) : rotate()).finally(() => { refreshFlight = null; });
  return refreshFlight;
}

/** `/api/auth/me` for a token — `null` when the token is expired/invalid. */
async function fetchProfile(accessToken: string): Promise<BackendProfile | null> {
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error('Profile temporarily unavailable');
    const body = await res.json();
    return body?.success && body.data ? (body.data as BackendProfile) : null;
  } catch (error) { throw error; }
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
  user: { id: string; phone: string; displayName: string; fullName?: string | null; username?: string; email?: string; status?: string; createdAt?: string; customer?: { id?: string; totalOrders?: number; totalSpentToman?: number } };
  roles: string[];
  permissions?: string[];
  publisherId?: string | null;
}): User {
  return {
    id: data.user.id,
    phone: data.user.phone,
    displayName: data.user.displayName,
    // Real name — kept apart from the display name on purpose.
    fullName: data.user.fullName || undefined,
    username: data.user.username || `user_${data.user.phone.slice(-4)}`,
    email: data.user.email,
    role: data.roles.includes('admin') ? 'admin' : data.roles.includes('publisher') ? 'vendor' : 'user',
    // Keep the backend roles/permissions: a storefront admin view that offers
    // receipt review without them would only fake the action in local state.
    roles: data.roles,
    permissions: data.permissions ?? [],
    publisherId: data.publisherId ?? null,
    addresses: [],
    wallet: undefined,
    createdAt: data.user.createdAt || new Date().toISOString(),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [tokens, setTokens] = useState<AuthTokens | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  const loginDemo = useCallback(() => {
    if (process.env.NODE_ENV !== 'development') return;
    sessionStorage.setItem(DEMO_STORAGE_KEY, 'true');
    setTokens(null);
    saveTokens(null);
    setUser({ ...DEMO_USER, addresses: [] });
    setIsDemo(true);
    setLoading(false);
  }, []);

  // Restore tokens from localStorage on mount.
  //
  // Access tokens live 15 minutes while refresh tokens live 7 days, so an
  // expired access token means "rotate", NOT "log the customer out" — the
  // previous version threw away the refresh token on the first 401.
  useEffect(() => {
    if (process.env.NODE_ENV === 'development' && sessionStorage.getItem(DEMO_STORAGE_KEY) === 'true') {
      setUser({ ...DEMO_USER, addresses: [] });
      setIsDemo(true);
      setLoading(false);
      return;
    }
    const saved = loadTokens();
    if (!saved) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setTokens(saved);

    void (async () => {
      let tokens = saved;
      let profile = await fetchProfile(tokens.accessToken);

      if (!profile) {
        const rotated = await rotateTokens(tokens.refreshToken);
        if (rotated) {
          tokens = rotated;
          setTokens(rotated);
          saveTokens(rotated);
          profile = await fetchProfile(tokens.accessToken);
        }
      }

      if (cancelled) return;
      if (!profile) {
        if (loadTokens()?.refreshToken === tokens.refreshToken) {
          setTokens(null);
          saveTokens(null);
        }
        setLoading(false);
        return;
      }

      const mapped = mapBackendUser(profile);
      mapped.addresses = await loadCustomerAddresses(tokens.accessToken);
      if (cancelled || loadTokens()?.accessToken !== tokens.accessToken) return;
      setUser(mapped);
      setLoading(false);
    })().catch(() => { if (!cancelled) setLoading(false); });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const sync = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      const current = loadTokens(); setTokens(current);
      if (!current) { setUser(null); return; }
      void fetchProfile(current.accessToken).then(async profile => {
        if (!alive || loadTokens()?.accessToken !== current.accessToken || !profile) return;
        const mapped = mapBackendUser(profile); mapped.addresses = await loadCustomerAddresses(current.accessToken);
        if (alive && loadTokens()?.accessToken === current.accessToken) setUser(mapped);
      }).catch(() => {});
    };
    window.addEventListener('storage', sync);
    return () => { alive = false; window.removeEventListener('storage', sync); };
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

  /**
   * Save profile edits and refresh the signed-in user from the server response.
   * Called from the account page, which can no longer "save" into local state
   * only — that is why every edit used to disappear on reload.
   */
  const updateProfile = useCallback(
    async (patch: ProfilePatch) => {
      if (!tokens?.accessToken) throw new Error('برای ویرایش اطلاعات ابتدا وارد شوید.');

      const res = await fetch('/api/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify(patch),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) {
        throw new Error(body?.message || 'ذخیره تغییرات ناموفق بود');
      }

      if (body.data) {
        const mapped = mapBackendUser(body.data as BackendProfile);
        // Addresses are not part of the profile payload — keep what we have.
        setUser((prev) => ({ ...mapped, addresses: prev?.addresses ?? [] }));
      }
    },
    [tokens]
  );

  /** Re-read the customer's addresses from the backend into the shared user. */
  const refreshAddresses = useCallback(async (): Promise<UserAddress[]> => {
    if (!tokens?.accessToken) return [];
    const addresses = await loadCustomerAddresses(tokens.accessToken);
    setUser((prev) => (prev ? { ...prev, addresses } : prev));
    return addresses;
  }, [tokens]);

  /**
   * Create a delivery address for the signed-in customer.
   *
   * Used by the CHECKOUT: a customer with no saved address used to be unable to
   * order at all (the checkout shipped a placeholder address id to the orders
   * API, which rejects it), and the only place to add one was the profile page.
   */
  const addAddress = useCallback(
    async (input: AddressInput): Promise<UserAddress> => {
      if (!tokens?.accessToken) {
        throw new Error('برای ثبت آدرس ابتدا وارد حساب خود شوید.');
      }
      const res = await fetch('/api/me/addresses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify(input),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success || !body?.data) {
        throw new Error(body?.message || 'ثبت آدرس ناموفق بود؛ لطفاً دوباره تلاش کنید.');
      }
      const created = body.data as UserAddress;
      // The backend may have cleared the previous default, so re-read the list
      // instead of guessing the local state.
      const fresh = await loadCustomerAddresses(tokens.accessToken);
      const addresses = fresh.length ? fresh : [created];
      setUser((prev) => (prev ? { ...prev, addresses } : prev));
      return addresses.find((a) => a.id === created.id) ?? created;
    },
    [tokens]
  );

  /** Delete a customer delivery address and refresh user state. */
  const deleteAddress = useCallback(
    async (id: string): Promise<void> => {
      if (!tokens?.accessToken) {
        throw new Error('برای حذف آدرس ابتدا وارد حساب خود شوید.');
      }
      const res = await fetch(`/api/me/addresses/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tokens.accessToken}`,
        },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || 'حذف آدرس ناموفق بود.');
      }
      const fresh = await loadCustomerAddresses(tokens.accessToken);
      setUser((prev) => (prev ? { ...prev, addresses: fresh } : prev));
    },
    [tokens]
  );

  /** Set default delivery address and refresh user state. */
  const setDefaultAddress = useCallback(
    async (id: string): Promise<void> => {
      if (!tokens?.accessToken) {
        throw new Error('برای تغییر آدرس پیش‌فرض ابتدا وارد حساب خود شوید.');
      }
      const res = await fetch(`/api/me/addresses/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify({ isDefault: true }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || 'تغییر آدرس پیش‌فرض ناموفق بود.');
      }
      const fresh = await loadCustomerAddresses(tokens.accessToken);
      setUser((prev) => (prev ? { ...prev, addresses: fresh } : prev));
    },
    [tokens]
  );

  /**
   * Rotate the access token. Reads the freshest stored pair, so a concurrent
   * rotation anywhere in the app is not overwritten by a stale closure.
   */
  const refreshSession = useCallback(async (): Promise<boolean> => {
    const current = loadTokens();
    if (!current?.refreshToken) return false;
    const rotated = await rotateTokens(current.refreshToken);
    if (!rotated) return false;
    setTokens(rotated);
    saveTokens(rotated);
    return true;
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
    setIsDemo(false);
    // Fire-and-forget: revoke the refresh token server-side (no proxy route
    // needed — the backend still rotates it on the next refresh attempt).
    const latest = loadTokens();
    if (latest?.refreshToken) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: latest.refreshToken }),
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
        isDemo,
        loginDemo,
        login,
        register,
        requestOtp,
        loginWithOtp,
        registerWithOtp,
        updateProfile,
        addAddress,
        deleteAddress,
        setDefaultAddress,
        refreshAddresses,
        refreshSession,
        logout,
        isAuthenticated: !!user && (!!tokens || (process.env.NODE_ENV === 'development' && isDemo)),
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
