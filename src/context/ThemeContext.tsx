'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

/* ===================================================================
   ThemeContext v5 — Multi-accent families + dark/light + custom.
   
   Each preset defines 5 independent accent families:
     primary  → lime/green  (CTAs, brand)
     warm     → amber       (kickstarter)
     cool     → sky         (shop cards)
     success  → emerald     (paid, in-stock)
     danger   → rose        (errors)
   
   Custom mode: user picks each family's accent hex independently.
   =================================================================== */

export type ThemeMode = 'dark' | 'light';
export type AccentPreset = 'onito' | 'warm' | 'ocean' | 'royal' | 'custom';

export interface AccentPresetConfig {
  id: AccentPreset;
  nameFa: string;
  nameEn: string;
  descriptionFa: string;
  primary: string;   // hex for --cap-400
  warm: string;      // hex for --caw-400
  cool: string;      // hex for --cac-400
  success: string;   // hex for --cas-400
  danger: string;    // hex for --cad-400
  tag?: string;
}

export const ACCENT_PRESETS: AccentPresetConfig[] = [
  {
    id: 'royal', nameFa: 'رویال', nameEn: 'Royal', descriptionFa: 'خانواده یکپارچه بنفش — تم اصلی سایت',
    primary: '#7c3aed', warm: '#8b5cf6', cool: '#7c3aed', success: '#10b981', danger: '#ef4444', tag: 'پیش‌فرض',
  },
  {
    id: 'onito', nameFa: 'اونیتو اصلی', nameEn: 'Onito', descriptionFa: 'سبز لیمویی + کهربایی + آبی + زمردی — هویت برند',
    primary: '#a3e635', warm: '#f59e0b', cool: '#38bdf8', success: '#10b981', danger: '#f43f5e',
  },
  {
    id: 'warm', nameFa: 'گرم و خاکی', nameEn: 'Warm Earth', descriptionFa: 'کهربایی + نارنجی + فیروزه‌ای + زمردی',
    primary: '#f59e0b', warm: '#f97316', cool: '#14b8a6', success: '#10b981', danger: '#ef4444',
  },
  {
    id: 'ocean', nameFa: 'اقیانوسی', nameEn: 'Ocean', descriptionFa: 'آبی + زرد + آسمانی + زمردی',
    primary: '#3b82f6', warm: '#eab308', cool: '#38bdf8', success: '#10b981', danger: '#ef4444',
  },
  {
    id: 'custom', nameFa: 'سفارشی', nameEn: 'Custom', descriptionFa: 'پالت رنگی که خودت ساختی',
    primary: '#7c3aed', warm: '#8b5cf6', cool: '#7c3aed', success: '#10b981', danger: '#ef4444',
  },
];

/* ═════════════════════════════════════════════════════════════════ */

export type AccentSlot = 'primary' | 'warm' | 'cool' | 'success' | 'danger';
export interface AccentSlotDef {
  id: AccentSlot; labelFa: string; descriptionFa: string;
}
export const ACCENT_SLOTS: AccentSlotDef[] = [
  { id: 'primary', labelFa: 'اصلی (دکمه‌ها)', descriptionFa: 'CTAs، لوگو، تب‌های فعال (lime/green)' },
  { id: 'warm',    labelFa: 'گرم (کیک‌استارتر)', descriptionFa: 'بج‌های پیش‌خرید، کارت کمپین (amber)' },
  { id: 'cool',    labelFa: 'سرد (فروشگاه)', descriptionFa: 'کارت بازی‌ها، جزئیات محصول (sky)' },
  { id: 'success', labelFa: 'موفقیت (پرداخت)', descriptionFa: 'موجودی، پرداخت‌شده، کیف پول (emerald)' },
  { id: 'danger',  labelFa: 'اخطار (خطا)', descriptionFa: 'رد شده، خطا، هشدار (rose)' },
];

export interface CustomAccent { [slot: string]: string }

interface ThemeContextType {
  mode: ThemeMode; accent: AccentPreset; isCustom: boolean; isThemePickerOpen: boolean;
  customAccents: CustomAccent;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setAccent: (accent: AccentPreset) => void;
  setIsThemePickerOpen: (open: boolean) => void;
  updateAccentSlot: (slot: AccentSlot, hex: string) => void;
  resetToPreset: (a: AccentPreset) => void;
  getAccentHex: (slot: AccentSlot) => string;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const STORAGE_KEY = 'onito_theme_v5';

interface Stored { mode: ThemeMode; accent: AccentPreset; custom?: CustomAccent }

/** Safe read of the persisted theme (SSR: no window, no storage). */
function readStored(): Stored | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

/** Generate 11-step scale (50..950) from hex at weight 400 */
function genScale(hex400: string): Record<string, string> {
  const h = hex400.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  const blend = (f: number) => `#${toHex(r * f + 255 * (1 - f))}${toHex(g * f + 255 * (1 - f))}${toHex(b * f + 255 * (1 - f))}`;
  const darken = (f: number) => `#${toHex(r * f)}${toHex(g * f)}${toHex(b * f)}`;
  const scale: Record<string, string> = {};
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
  for (const s of steps) {
    if (s === 400) scale[`--${s}`] = hex400;
    else if (s < 400) scale[`--${s}`] = blend(0.94 - (s - 50) * 0.006);
    else if (s <= 600) scale[`--${s}`] = darken(1 - (s - 400) * 0.002);
    else scale[`--${s}`] = darken(0.85 - (s - 700) * 0.015);
  }
  return scale;
}

function applyScaleToRoot(prefix: string, hex400: string) {
  const root = document.documentElement;
  const scale = genScale(hex400);
  for (const [k, v] of Object.entries(scale)) root.style.setProperty(`${prefix}${k}`, v);
}
function clearScaleFromRoot(prefix: string) {
  const root = document.documentElement;
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
  for (const s of steps) root.style.removeProperty(`${prefix}${s}`);
}

const FAMILY_PREFIX: Record<AccentSlot, string> = {
  primary: '--cap-', warm: '--caw-', cool: '--cac-', success: '--cas-', danger: '--cad-',
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeS] = useState<ThemeMode>('light');
  const [accent, setAccentS] = useState<AccentPreset>('royal');
  const [customAccents, setCustom] = useState<CustomAccent>({});
  const [open, setOpen] = useState(false);
  const isCustom = accent === 'custom';

  /* The first paint already has the right theme because the inline script in
     app/layout.tsx stamps data-mode/data-accent before hydration; this effect
     only syncs React's state to it (running after hydration, so no mismatch). */
  useEffect(() => {
    const s = readStored();
    if (!s) return;
    if (s.mode) setModeS(s.mode);
    if (s.accent) setAccentS(s.accent);
    if (s.custom) setCustom(s.custom);
  }, []);

  /* Skip the very first save: on mount it would persist the default `light`
     over a stored dark theme before the restore above has landed. */
  const hasSavedOnce = React.useRef(false);

  useEffect(() => {
    if (!hasSavedOnce.current) { hasSavedOnce.current = true; return; }
    const payload: Stored = { mode, accent };
    if (isCustom && Object.keys(customAccents).length) payload.custom = customAccents;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload)); } catch {}
  }, [mode, accent, customAccents, isCustom]);

  const applyToDOM = useCallback(() => {
    const root = document.documentElement;
    root.setAttribute('data-mode', mode);
    root.setAttribute('data-theme', '');
    if (!isCustom) {
      root.setAttribute('data-accent', accent);
      // clear inline styles
      for (const prefix of Object.values(FAMILY_PREFIX)) clearScaleFromRoot(prefix);
      clearScaleFromRoot('--cx-');
    } else {
      root.removeAttribute('data-accent');
      for (const slot of ACCENT_SLOTS) {
        const hex = customAccents[slot.id] || ACCENT_PRESETS.find(p => p.id === 'onito')![slot.id];
        applyScaleToRoot(FAMILY_PREFIX[slot.id], hex);
      }
      // extended → primary
      const pHex = customAccents['primary'] || '#8b5cf6';
      applyScaleToRoot('--cx-', pHex);
    }
  }, [mode, accent, customAccents, isCustom]);

  useEffect(() => { applyToDOM(); }, [applyToDOM]);

  const setMode = useCallback((m: ThemeMode) => setModeS(m), []);
  const toggleMode = useCallback(() => setModeS(prev => prev === 'dark' ? 'light' : 'dark'), []);
  const setAccent = useCallback((a: AccentPreset) => { setAccentS(a); if (a !== 'custom') setCustom({}); }, []);
  const updateAccentSlot = useCallback((slot: AccentSlot, hex: string) => {
    setCustom(prev => ({ ...prev, [slot]: hex }));
    if (accent !== 'custom') setAccentS('custom');
  }, [accent]);
  const resetToPreset = useCallback((a: AccentPreset) => { setAccentS(a); setCustom({}); }, []);
  const getAccentHex = useCallback((slot: AccentSlot): string => {
    if (isCustom && customAccents[slot]) return customAccents[slot];
    const preset = ACCENT_PRESETS.find(p => p.id === accent) || ACCENT_PRESETS[0];
    return preset[slot];
  }, [isCustom, customAccents, accent]);

  return (
    <ThemeContext.Provider value={{
      mode, accent, isCustom, isThemePickerOpen: open, customAccents,
      setMode, toggleMode, setAccent, setIsThemePickerOpen: setOpen,
      updateAccentSlot, resetToPreset, getAccentHex,
    }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme requires ThemeProvider');
  return ctx;
}