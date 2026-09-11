"use client";

import React, { useEffect, useState } from "react";
import { Modal, Field, inputCls, primaryBtn, ghostBtn } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import type { UpdateOrderBody } from "@onito/shared-types";

export interface OrderEditData {
  id: string;
  orderNumber: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  orderStatus: string;
  paymentStatus: string;
  customerNotes?: string | null;
  internalNotes?: string | null;
  address?: {
    province?: string | null;
    city?: string | null;
    fullAddress?: string | null;
    postalCode?: string | null;
  } | null;
}

interface OrderEditModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  order: OrderEditData | null;
}

const ORDER_STATUS_OPTIONS = [
  { value: "pending_payment", label: "در انتظار پرداخت" },
  { value: "in_review", label: "در حال بررسی رسید" },
  { value: "processing", label: "در حال پردازش" },
  { value: "preparing", label: "آماده‌سازی در انبار" },
  { value: "ready_to_ship", label: "آماده ارسال" },
  { value: "shipped", label: "تحویل به پست/پیک" },
  { value: "delivered", label: "تحویل داده شده" },
  { value: "completed", label: "تکمیل شده" },
  { value: "cancelled", label: "لغو شده" },
  { value: "refunded", label: "مرجوع / مسترد شده" },
];

const PAYMENT_STATUS_OPTIONS = [
  { value: "pending", label: "پرداخت نشده" },
  { value: "under_review", label: "در انتظار بررسی فیش" },
  { value: "receipt_uploaded", label: "فیش آپلود شده" },
  { value: "verified_paid", label: "تأیید و پرداخت شده" },
  { value: "partially_paid", label: "پرداخت اقساطی / بخشی" },
  { value: "failed", label: "ناموفق" },
  { value: "refunded", label: "مسترد شده" },
];

export default function OrderEditModal({
  open,
  onClose,
  onSaved,
  order,
}: OrderEditModalProps) {
  const { api } = useAuth();

  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [orderStatus, setOrderStatus] = useState("pending_payment");
  const [paymentStatus, setPaymentStatus] = useState("pending");
  const [province, setProvince] = useState("");
  const [city, setCity] = useState("");
  const [fullAddress, setFullAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (order) {
      setRecipientName(order.recipientName || "");
      setRecipientPhone(order.recipientPhone || "");
      setOrderStatus(order.orderStatus || "pending_payment");
      setPaymentStatus(order.paymentStatus || "pending");
      setProvince(order.address?.province || "");
      setCity(order.address?.city || "");
      setFullAddress(order.address?.fullAddress || "");
      setPostalCode(order.address?.postalCode || "");
      setCustomerNotes(order.customerNotes || "");
      setInternalNotes(order.internalNotes || "");
    }
    setError(null);
  }, [order, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;

    setBusy(true);
    setError(null);

    const payload: UpdateOrderBody = {
      recipientName: recipientName.trim() || undefined,
      recipientPhone: recipientPhone.trim() || undefined,
      orderStatus: orderStatus as any,
      paymentStatus: paymentStatus as any,
      province: province.trim() || undefined,
      city: city.trim() || undefined,
      fullAddress: fullAddress.trim() || undefined,
      postalCode: postalCode.trim() || undefined,
      customerNotes: customerNotes.trim() || undefined,
      internalNotes: internalNotes.trim() || undefined,
    };

    try {
      await api.orders.update(order.id, payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در به‌روزرسانی سفارش");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={order ? `ویرایش سفارش ${order.orderNumber}` : "ویرایش سفارش"}
      wide
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h4 className="text-xs font-bold text-slate-800 mb-2">اطلاعات تحویل و گیرنده</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="نام و نام خانوادگی گیرنده">
              <input
                className={inputCls}
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
              />
            </Field>
            <Field label="شماره تماس گیرنده">
              <input
                dir="ltr"
                className={inputCls}
                value={recipientPhone}
                onChange={(e) => setRecipientPhone(e.target.value)}
              />
            </Field>
          </div>
        </div>

        <div className="border-b border-slate-100 pb-3">
          <h4 className="text-xs font-bold text-slate-800 mb-2">آدرس پستی مرسوله</h4>
          <div className="grid gap-3 sm:grid-cols-3 mb-3">
            <Field label="استان">
              <input
                className={inputCls}
                value={province}
                onChange={(e) => setProvince(e.target.value)}
              />
            </Field>
            <Field label="شهر">
              <input
                className={inputCls}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </Field>
            <Field label="کد پستی">
              <input
                dir="ltr"
                className={inputCls}
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
              />
            </Field>
          </div>
          <Field label="نشانی کامل پستی (خیابان، کوچه، پلاک، واحد)">
            <textarea
              rows={2}
              className={inputCls}
              value={fullAddress}
              onChange={(e) => setFullAddress(e.target.value)}
            />
          </Field>
        </div>

        <div className="border-b border-slate-100 pb-3">
          <h4 className="text-xs font-bold text-slate-800 mb-2">وضعیت سفارش و پرداخت</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="وضعیت سفارش">
              <select
                className={inputCls}
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value)}
              >
                {ORDER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="وضعیت پرداخت">
              <select
                className={inputCls}
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
              >
                {PAYMENT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold text-slate-800 mb-2">یادداشت‌ها</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="یادداشت ثبت‌شده توسط مشتری">
              <textarea
                rows={2}
                className={inputCls}
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
              />
            </Field>
            <Field label="یادداشت‌های محرمانه داخلی مدیریت">
              <textarea
                rows={2}
                className={inputCls}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="یادداشت‌های داخلی و توضیحات وضعیت پیگیری…"
              />
            </Field>
          </div>
        </div>

        {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600">{error}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className={ghostBtn}>
            انصراف
          </button>
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "در حال ذخیره…" : "ذخیره تغییرات سفارش"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
