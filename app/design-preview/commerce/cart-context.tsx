'use client';
import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { products } from '../catalog-data';

export type DemoCart = Record<string, number>;
export type Shipping = 'post' | 'express';
export type Outcome = 'success' | 'failed' | 'pending';
export type CheckoutDraft = { address: { name: string; phone: string; province: string; city: string; street: string; postal: string }; shipping: Shipping; installment: boolean; wallet: boolean; receipt?: boolean };
export type Attempt = { id: string; cart: DemoCart; coupon: boolean; shipping: Shipping; installment: boolean; wallet: boolean; outcome: Outcome };
function cleanCart(value: unknown): DemoCart {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(products.flatMap(product => { const count = (value as DemoCart)[product.id]; return Number.isInteger(count) && count > 0 ? [[product.id, Math.min(count, 5)]] : []; }));
}
const Context = createContext<{ cart: DemoCart; setCart: Dispatch<SetStateAction<DemoCart>>; coupon: boolean; setCoupon: Dispatch<SetStateAction<boolean>>; ready: boolean; attempt: Attempt | null; setAttempt: Dispatch<SetStateAction<Attempt | null>>; draft: CheckoutDraft | null; setDraft: Dispatch<SetStateAction<CheckoutDraft | null>> } | null>(null);
export function PreviewCartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<DemoCart>({});
  const [coupon, setCoupon] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<CheckoutDraft | null>(null);
  useEffect(() => { try {
    const saved = JSON.parse(localStorage.getItem('onito-preview-cart-v1') || '{}'); setCart(cleanCart(saved.cart)); setCoupon(saved.coupon === true);
    const value = JSON.parse(localStorage.getItem('onito-preview-attempt-v1') || 'null');
    if (value && typeof value.id === 'string' && /^DEMO-\d+$/.test(value.id) && ['success', 'failed', 'pending'].includes(value.outcome)) setAttempt({ id: value.id, cart: cleanCart(value.cart), coupon: value.coupon === true, shipping: value.shipping === 'express' ? 'express' : 'post', installment: value.installment === true, wallet: value.wallet === true, outcome: value.outcome });
  } catch {} setReady(true); }, []);
  useEffect(() => { if (!ready) return; try { localStorage.setItem('onito-preview-cart-v1', JSON.stringify({ cart: cleanCart(cart), coupon })); } catch {} }, [cart, coupon, ready]);
  useEffect(() => { if (!ready) return; try { if (attempt) localStorage.setItem('onito-preview-attempt-v1', JSON.stringify(attempt)); } catch {} }, [attempt, ready]);
  return <Context.Provider value={{ cart, setCart, coupon, setCoupon, ready, attempt, setAttempt, draft, setDraft }}>{children}</Context.Provider>;
}
export function usePreviewCart() { const context = useContext(Context); if (!context) throw new Error('PreviewCartProvider is required'); return context; }
