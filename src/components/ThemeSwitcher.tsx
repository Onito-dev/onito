'use client';

import React, { useState } from 'react';
import { Paintbrush, X, CheckCircle2, Sun, Moon, Settings, RotateCcw } from 'lucide-react';
import { useTheme, ACCENT_PRESETS, ACCENT_SLOTS, AccentPreset, AccentSlot } from '../context/ThemeContext';

type PanelView = 'presets' | 'custom';

export const ThemeSwitcher: React.FC = () => {
  const {
    mode, accent, isCustom, isThemePickerOpen, setIsThemePickerOpen,
    setMode, setAccent, updateAccentSlot, getAccentHex, resetToPreset,
  } = useTheme();
  const [view, setView] = useState<PanelView>('presets');

  return (
    <>
      {/* Desktop-only: on phones this floating button covered product cards and
          duplicated the header toggle. The palette now opens from the header's
          mobile drawer (تم و رنگ‌بندی). */}
      <button id="theme-switcher-btn" onClick={() => { setIsThemePickerOpen(!isThemePickerOpen); setView('presets'); }}
        className="hidden lg:flex fixed bottom-8 right-4 z-50 w-11 h-11 rounded-2xl bg-[var(--cs-surface-high,#1e1e24)] border border-[var(--cs-border-medium,rgba(255,255,255,.1))] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:border-[var(--cap-400)] shadow-xl items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 backdrop-blur-md"
        aria-label="تغییر تم و رنگ‌بندی">
        <Paintbrush className="w-5 h-5" />
      </button>

      {isThemePickerOpen && (
        <>
          <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm" onClick={() => setIsThemePickerOpen(false)} />
          <div className="fixed bottom-24 right-4 z-[70] lg:bottom-8 w-[380px] max-w-[calc(100vw-2rem)] max-h-[78vh] overflow-y-auto bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-2xl shadow-2xl p-5 space-y-4 animate-in slide-in-from-bottom-4 fade-in">

            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Paintbrush className="w-4 h-4" style={{color:'var(--cap-400)'}} />
                <h3 className="text-sm font-black text-[var(--cs-text)]">{view === 'presets' ? 'انتخاب تم' : 'ساخت تم سفارشی'}</h3>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
                  className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 text-xs font-bold ${mode === 'dark' ? 'bg-[var(--cs-surface-high)] text-[var(--cs-text)]' : 'bg-amber-400/20 text-amber-600 dark:text-amber-400'}`}
                  title={mode === 'dark' ? 'حالت تاریک' : 'حالت روشن'}>
                  {mode === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                </button>
                <button onClick={() => setView(view === 'presets' ? 'custom' : 'presets')}
                  className={`p-1.5 rounded-lg transition-colors ${view === 'custom' ? 'bg-[var(--cap-400)]/15 text-[var(--cap-400)]' : 'bg-[var(--cs-surface-high)] text-[var(--cs-text-muted)]'}`}
                  title="ساخت تم سفارشی"><Settings className="w-3.5 h-3.5" /></button>
                <button onClick={() => setIsThemePickerOpen(false)} className="p-1 rounded-lg hover:bg-[var(--cs-surface-high)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]"><X className="w-4 h-4" /></button>
              </div>
            </div>

            {view === 'presets' ? (
              <>
                <p className="text-xs text-[var(--cs-text-muted)]">چهار پالت آماده با ۵ خانواده رنگی هماهنگ. هر کدام را انتخاب کن تا زنده تغییر کند.</p>
                <div className="grid grid-cols-2 gap-2">
                  {ACCENT_PRESETS.map(p => {
                    const active = accent === p.id;
                    return (
                      <button key={p.id} onClick={() => p.id === 'custom' ? setView('custom') : resetToPreset(p.id)}
                        className={`relative flex flex-col gap-2 p-3 rounded-xl border transition-all text-right ${active && !isCustom ? 'border-[var(--cap-400)]/50 bg-[var(--cap-400)]/5 shadow-md' : 'border-[var(--cs-border-medium)] bg-[var(--cs-surface-raised)]'}`}>
                        {active && !isCustom && <span className="absolute top-2 left-2"><CheckCircle2 className="w-4 h-4" style={{color:'var(--cap-400)'}} /></span>}
                        {/* Mini palette preview: 5 dots */}
                        <div className="flex gap-1">
                          {(['primary','warm','cool','success','danger'] as AccentSlot[]).map(s => (
                            <div key={s} className="w-5 h-5 rounded-full border border-[var(--cs-border-medium)]" style={{backgroundColor: p[s]}} />
                          ))}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-[var(--cs-text)]">{p.nameFa}</div>
                          <div className="text-xs text-[var(--cs-text-muted)]">{p.descriptionFa}</div>
                        </div>
                        {p.tag && <span className="absolute bottom-2 left-2 text-[11px] font-bold px-1.5 py-0.5 rounded-md border" style={{color:'var(--cap-400)',borderColor:'var(--cap-400)'}}>{p.tag}</span>}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-[var(--cs-text-muted)]">هر خانواده رنگی را جداگانه انتخاب کن. تغییرات لحظه‌ای اعمال می‌شود.{isCustom && <span className="font-bold" style={{color:'var(--cap-400)'}}> (تم سفارشی فعال است)</span>}</p>
                
                <div className={`text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${mode === 'dark' ? 'bg-slate-800 text-slate-300' : 'bg-amber-100 text-amber-800'}`}>
                  {mode === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                  <span>{mode === 'dark' ? 'حالت تاریک' : 'حالت روشن'}</span>
                </div>

                <div className="space-y-2">
                  {ACCENT_SLOTS.map(slot => {
                    const value = getAccentHex(slot.id);
                    return (
                      <div key={slot.id} className="flex items-center gap-2.5 bg-[var(--cs-surface-raised)] p-2 rounded-xl border border-[var(--cs-border-subtle)]">
                        <div className="relative shrink-0">
                          <input type="color" value={value} onChange={e => updateAccentSlot(slot.id, e.target.value)}
                            className="w-8 h-8 rounded-lg cursor-pointer border-0 p-0 bg-transparent" />
                          <div className="absolute inset-0 rounded-lg pointer-events-none border border-[var(--cs-border-medium)]" style={{backgroundColor: value}} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[var(--cs-text)]">{slot.labelFa}</div>
                          <div className="text-xs text-[var(--cs-text-muted)]">{slot.descriptionFa}</div>
                        </div>
                        <span className="text-xs font-mono text-[var(--cs-text-muted)] shrink-0">{value}</span>
                      </div>
                    );
                  })}
                </div>

                <button onClick={() => resetToPreset('onito')}
                  className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--cs-surface-high)] hover:bg-[var(--cs-surface-raised)] text-xs font-bold text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] transition-colors border border-[var(--cs-border-medium)]">
                  <RotateCcw className="w-3.5 h-3.5" /> بازنشانی به تم پیش‌فرض
                </button>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
};