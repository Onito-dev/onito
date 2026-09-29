'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import type { WalletTransaction } from '../types';

/**
 * The customer wallet, as the BACKEND knows it.
 *
 * The storefront used to invent a wallet (balance 1,850,000, locked amounts,
 * a full ledger) whenever the API had no wallet, which made checkout refuse to
 * use money the profile claimed existed. There is exactly one source of truth:
 * `GET /api/wallet` → `GET /api/v1/wallet/me`.
 *
 * Money only ever enters through an admin/finance credit (or system cashback) —
 * customers cannot top up — and the balance can only be spent on NEW orders.
 */
export interface WalletSummary {
  balanceToman: number;
  blockedToman: number;
  cashbackToman: number;
  /**
   * The system cashback policy. `ratePercent` is applied to an order's GOODS
   * (after coupon, excluding shipping and any installment interest/fees) and is
   * credited as each payment is approved. `isActive: false` — or a rate of 0 —
   * means the profile must NOT advertise cashback at all.
   */
  cashbackPolicy: { ratePercent: number; isActive: boolean };
  transactions: WalletTransaction[];
}

const EMPTY_WALLET: WalletSummary = {
  balanceToman: 0,
  blockedToman: 0,
  cashbackToman: 0,
  // Off unless the backend says otherwise: a failed read must never promise money.
  cashbackPolicy: { ratePercent: 0, isActive: false },
  transactions: [],
};

const STATUS_MAP: Record<string, WalletTransaction['status']> = {
  succeeded: 'success',
  pending: 'pending',
  under_review: 'under_review',
  failed: 'failed',
  rejected: 'rejected',
};

const TYPE_MAP: Record<string, WalletTransaction['type']> = {
  deposit: 'deposit',
  withdraw: 'withdraw',
  order_pay: 'order_pay',
  installment_pay: 'installment_pay',
  cashback: 'cashback',
  refund: 'refund',
};

function toNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toFaDate(value: unknown): string {
  if (!value) return '';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(date);
  } catch {
    return '';
  }
}

/** Backend ledger rows → the store shape the wallet UI renders. */
function mapWallet(raw: unknown): WalletSummary {
  if (!raw || typeof raw !== 'object') return EMPTY_WALLET;
  const wallet = raw as {
    balanceToman?: unknown;
    blockedToman?: unknown;
    cashbackToman?: unknown;
    cashbackPolicy?: { ratePercent?: unknown; isActive?: unknown };
    transactions?: unknown[];
  };
  const transactions = Array.isArray(wallet.transactions) ? wallet.transactions : [];
  const rate = toNumber(wallet.cashbackPolicy?.ratePercent);

  return {
    balanceToman: toNumber(wallet.balanceToman),
    blockedToman: toNumber(wallet.blockedToman),
    cashbackToman: toNumber(wallet.cashbackToman),
    cashbackPolicy: {
      ratePercent: rate > 0 && rate <= 100 ? rate : 0,
      isActive: wallet.cashbackPolicy?.isActive === true,
    },
    transactions: transactions.map((entry) => {
      const tx = (entry ?? {}) as Record<string, unknown>;
      const type = String(tx.type ?? 'deposit');
      return {
        id: String(tx.id ?? ''),
        type: TYPE_MAP[type] ?? 'deposit',
        amountToman: toNumber(tx.amountToman),
        titleFa: tx.titleFa ? String(tx.titleFa) : 'تراکنش کیف پول',
        descriptionFa: '',
        dateFa: toFaDate(tx.createdAt),
        date: tx.createdAt ? String(tx.createdAt) : '',
        trackingCode: tx.trackingCode ? String(tx.trackingCode) : undefined,
        status: STATUS_MAP[String(tx.status ?? 'pending')] ?? 'pending',
        receiptImageUrl: tx.receiptImageUrl ? String(tx.receiptImageUrl) : undefined,
        relatedOrderId: tx.relatedOrderId ? String(tx.relatedOrderId) : undefined,
      };
    }),
  };
}

/**
 * Read the signed-in customer's wallet. Refetches on demand (`refresh`) — used
 * by checkout after an order settles from the wallet balance.
 */
export function useWallet(): {
  wallet: WalletSummary;
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const { tokens, isAuthenticated } = useAuth();
  const [wallet, setWallet] = useState<WalletSummary>(EMPTY_WALLET);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!tokens?.accessToken) {
      setWallet(EMPTY_WALLET);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/wallet', {
        headers: { Authorization: `Bearer ${tokens.accessToken}` },
      });
      const result = await response.json().catch(() => null) as
        | { success?: boolean; data?: unknown }
        | null;
      // A failed read must NOT fabricate money: fall back to an empty wallet.
      setWallet(result?.success ? mapWallet(result.data) : EMPTY_WALLET);
    } catch {
      setWallet(EMPTY_WALLET);
    } finally {
      setLoading(false);
    }
  }, [tokens?.accessToken]);

  useEffect(() => {
    if (isAuthenticated) void refresh();
    else setWallet(EMPTY_WALLET);
  }, [isAuthenticated, refresh]);

  return { wallet, loading, refresh };
}
