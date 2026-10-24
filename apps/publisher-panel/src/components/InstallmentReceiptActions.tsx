"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa, formatToman } from "@/lib/format";

export interface PendingInstallmentReceipt {
  id: string;
  installmentNumber: number;
  amountToman: number;
  dueLabelFa?: string | null;
  status: string;
  orderItem?: { titleFa: string } | null;
  payment?: { receiptImageUrl?: string | null } | null;
}

export default function InstallmentReceiptActions({
  installments,
  onVerified,
}: {
  installments: PendingInstallmentReceipt[];
  onVerified?: () => void;
}) {
  const { api, me } = useAuth();
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, string>>({});
  const canVerify = me?.permissions.includes("payments.verify") ||
    me?.roles.some((role) => role === "super_admin" || role === "admin");

  async function verify(id: string, action: "approve" | "reject") {
    if (inFlight.current.has(id) || results[id]) return;
    inFlight.current.add(id);
    setBusy((prev) => ({ ...prev, [id]: true }));
    setErrors((prev) => ({ ...prev, [id]: "" }));
    try {
      await api.installments.verify(id, { action });
      setResults((prev) => ({
        ...prev,
        [id]: action === "approve" ? "رسید قسط تأیید شد" : "رسید قسط رد شد",
      }));
      onVerified?.();
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [id]: err instanceof Error ? err.message : "خطا در بررسی رسید قسط",
      }));
    } finally {
      inFlight.current.delete(id);
      setBusy((prev) => ({ ...prev, [id]: false }));
    }
  }

  if (!installments.length) return null;

  return (
    <div className="mt-2 min-w-56 space-y-2">
      {installments.map((inst) => (
        <div key={inst.id} className="rounded-lg border border-violet-100 bg-violet-50 p-2 text-xs">
          <div className="font-semibold text-violet-800">
            {inst.dueLabelFa || `قسط ${formatNumberFa(inst.installmentNumber)}`}
            {" — "}{formatToman(inst.amountToman)}
          </div>
          {inst.orderItem?.titleFa && <div className="mt-1 text-slate-600">{inst.orderItem.titleFa}</div>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {inst.payment?.receiptImageUrl && (
              <a href={inst.payment.receiptImageUrl} target="_blank" rel="noreferrer" className="text-blue-700 underline">
                مشاهده رسید
              </a>
            )}
            {results[inst.id] ? (
              <span role="status" className="font-semibold text-slate-700">{results[inst.id]}</span>
            ) : canVerify ? (
              <>
                <button type="button" disabled={busy[inst.id]} onClick={() => verify(inst.id, "approve")}
                  className="rounded-lg bg-emerald-600 px-2 py-1 text-white disabled:opacity-50">
                  {busy[inst.id] ? "در حال ثبت…" : "تأیید رسید قسط"}
                </button>
                <button type="button" disabled={busy[inst.id]} onClick={() => verify(inst.id, "reject")}
                  className="rounded-lg border border-rose-200 bg-white px-2 py-1 text-rose-700 disabled:opacity-50">
                  رد
                </button>
              </>
            ) : <span className="text-slate-500">در انتظار بررسی رسید</span>}
          </div>
          {errors[inst.id] && <p role="alert" className="mt-2 text-rose-700">{errors[inst.id]}</p>}
        </div>
      ))}
    </div>
  );
}

