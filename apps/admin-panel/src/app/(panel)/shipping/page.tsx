"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { shippingCarrierLabel } from "@onito/shared-types/shipping";
import { Search, Save, Plus, Pencil, X } from "lucide-react";
import type { ShippingMethod, Shipment, CreateShippingMethodBody } from "@onito/shared-types";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa, formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination } from "@/components/ui";

const SHIPMENT_STATUSES = ["pending", "shipped", "in_transit", "delivered", "returned"];

const SHIPMENT_STATUS_META: Record<string, { label: string; tone: "amber" | "blue" | "green" | "red" | "slate" }> = {
  pending: { label: "در حال آماده‌سازی", tone: "amber" },
  shipped: { label: "ارسال شد", tone: "blue" },
  in_transit: { label: "در مسیر", tone: "blue" },
  delivered: { label: "تحویل شد", tone: "green" },
  returned: { label: "مرجوع شد", tone: "red" },
};

const PRICING_MODE_LABELS: Record<string, string> = {
  free: "رایگان",
  fixed: "مبلغ ثابت",
  recipient_pays: "پس‌کرایه",
};

interface MethodForm {
  nameFa: string;
  carrier: string;
  pricingMode: "free" | "fixed" | "recipient_pays";
  baseCostToman: string;
  isActive: boolean;
}

const EMPTY_METHOD_FORM: MethodForm = {
  nameFa: "",
  carrier: "",
  pricingMode: "fixed",
  baseCostToman: "",
  isActive: true,
};

const SHIPMENT_STATUS_OPTIONS = ["", "pending", "shipped", "in_transit", "delivered", "returned"];

export default function ShippingPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [shipmentStatus, setShipmentStatus] = useState("");
  const [page, setPage] = useState(1);

  const [methods, setMethods] = useState<ShippingMethod[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [shipmentTotalPages, setShipmentTotalPages] = useState(1);
  const [shipmentTotal, setShipmentTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // فرم ساخت/ویرایش روش ارسال
  const [methodFormOpen, setMethodFormOpen] = useState(false);
  const [editingMethodId, setEditingMethodId] = useState<string | null>(null);
  const [methodForm, setMethodForm] = useState<MethodForm>(EMPTY_METHOD_FORM);
  const [savingMethod, setSavingMethod] = useState(false);

  // ویرایش مرسوله
  const [editingShipmentId, setEditingShipmentId] = useState<string | null>(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [updatingShipment, setUpdatingShipment] = useState(false);

  const fetchMethods = useCallback(() => {
    api.shipping.methods
      .list({ page: 1, pageSize: 100 })
      .then((res) => {
        const paginated = res as unknown as Paginated<ShippingMethod>;
        setMethods(paginated.data ?? []);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "خطا در دریافت روش‌های ارسال");
      });
  }, [api]);

  const fetchShipments = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.shipping.shipments
        .list({
          page: targetPage,
          pageSize: 10,
          search: appliedSearch || undefined,
          status: shipmentStatus || undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<Shipment>;
          if (cancelled) return;
          setShipments(paginated.data ?? []);
          setShipmentTotal(paginated.total ?? 0);
          setShipmentTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "خطا در دریافت مرسولات");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, shipmentStatus]
  );

  useEffect(() => {
    fetchMethods();
  }, [fetchMethods]);

  useEffect(() => fetchShipments(page), [fetchShipments, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function openCreateMethod() {
    setMethodForm(EMPTY_METHOD_FORM);
    setEditingMethodId(null);
    setMethodFormOpen(true);
    setError(null);
  }

  function openEditMethod(m: ShippingMethod) {
    setMethodForm({
      nameFa: m.nameFa,
      carrier: m.carrier ?? "",
      pricingMode: m.pricingMode,
      baseCostToman: String(m.baseCostToman),
      isActive: m.isActive,
    });
    setEditingMethodId(m.id);
    setMethodFormOpen(true);
    setError(null);
  }

  async function submitMethodForm(e: React.FormEvent) {
    e.preventDefault();
    if (!methodForm.nameFa.trim()) {
      setError("نام روش ارسال الزامی است.");
      return;
    }
    setSavingMethod(true);
    setError(null);
    const body: CreateShippingMethodBody = {
      nameFa: methodForm.nameFa.trim(),
      carrier: methodForm.carrier.trim() || undefined,
      pricingMode: methodForm.pricingMode,
      baseCostToman:
        methodForm.pricingMode === "fixed" ? Number(methodForm.baseCostToman) || 0 : 0,
      isActive: methodForm.isActive,
    };
    try {
      if (editingMethodId) {
        await api.shipping.methods.update(editingMethodId, body);
      } else {
        await api.shipping.methods.create(body);
      }
      setMethodFormOpen(false);
      fetchMethods();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ذخیرهٔ روش ارسال");
    } finally {
      setSavingMethod(false);
    }
  }

  function startEditShipment(s: Shipment) {
    setEditingShipmentId(s.id);
    setTrackingNumber(s.trackingNumber ?? "");
    setNewStatus(s.status);
    setError(null);
  }

  async function updateShipment() {
    if (!editingShipmentId) return;
    setUpdatingShipment(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      if (trackingNumber.trim()) body.trackingNumber = trackingNumber.trim();
      if (newStatus) body.status = newStatus;
      await api.shipping.shipments.update(editingShipmentId, body);
      setEditingShipmentId(null);
      fetchShipments(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در به‌روزرسانی مرسوله");
    } finally {
      setUpdatingShipment(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ارسال</h1>
          <p className="mt-1 text-xs text-slate-500">
            روش‌های ارسال و پیگیری مرسولات
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateMethod}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          روش جدید
        </button>
      </header>

      {error ? <ErrorBox message={error} /> : null}

      {/* فرم ساخت/ویرایش روش ارسال */}
      {methodFormOpen && (
        <form
          onSubmit={submitMethodForm}
          className="mb-6 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5"
        >
          <h2 className="mb-4 text-sm font-bold text-indigo-900">
            {editingMethodId ? "ویرایش روش ارسال" : "روش ارسال جدید"}
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">نام *</label>
              <input
                value={methodForm.nameFa}
                onChange={(e) => setMethodForm({ ...methodForm, nameFa: e.target.value })}
                placeholder="پست پیشتاز"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">شرکت حمل</label>
              <input
                value={methodForm.carrier}
                onChange={(e) => setMethodForm({ ...methodForm, carrier: e.target.value })}
                placeholder="پست جمهوری اسلامی"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">نحوهٔ قیمت‌گذاری</label>
              <select
                value={methodForm.pricingMode}
                onChange={(e) =>
                  setMethodForm({ ...methodForm, pricingMode: e.target.value as MethodForm["pricingMode"] })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="fixed">مبلغ ثابت</option>
                <option value="free">رایگان</option>
                <option value="recipient_pays">پس‌کرایه</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">هزینه (تومان)</label>
              <input
                type="number"
                value={methodForm.baseCostToman}
                onChange={(e) => setMethodForm({ ...methodForm, baseCostToman: e.target.value })}
                disabled={methodForm.pricingMode !== "fixed"}
                placeholder="80000"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={methodForm.isActive}
                onChange={(e) => setMethodForm({ ...methodForm, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              فعال
            </label>
            <button
              type="submit"
              disabled={savingMethod}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingMethod ? "در حال ذخیره…" : editingMethodId ? "ذخیرهٔ تغییرات" : "ایجاد روش"}
            </button>
            <button
              type="button"
              onClick={() => setMethodFormOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
            >
              انصراف
            </button>
          </div>
        </form>
      )}

      {/* جدول روش‌ها */}
      <h2 className="mb-3 text-sm font-bold text-slate-700">روش‌های ارسال</h2>
      <div className="mb-8 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
              <th className="px-4 py-3 text-start">نام</th>
              <th className="px-4 py-3 text-start">شرکت حمل</th>
              <th className="px-4 py-3 text-start">نحوهٔ قیمت</th>
              <th className="px-4 py-3 text-start">هزینه</th>
              <th className="px-4 py-3 text-start">وضعیت</th>
              <th className="px-4 py-3 text-start">عملیات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {methods.map((m) => (
              <tr key={m.id} className="transition-colors hover:bg-slate-50">
                <td className="px-4 py-3 font-medium text-slate-900">{m.nameFa}</td>
                <td className="px-4 py-3 text-slate-600">{m.carrier ?? "—"}</td>
                <td className="px-4 py-3 text-slate-600">
                  {PRICING_MODE_LABELS[m.pricingMode] ?? m.pricingMode}
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-900">
                  {m.pricingMode === "fixed" ? formatToman(m.baseCostToman) : "—"}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={m.isActive ? "green" : "slate"}>
                    {m.isActive ? "فعال" : "غیرفعال"}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => openEditMethod(m)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    ویرایش
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* مرسولات */}
      <h2 className="mb-3 text-sm font-bold text-slate-700">مرسولات</h2>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی شمارهٔ سفارش…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </form>

        <select
          value={shipmentStatus}
          onChange={(e) => {
            setShipmentStatus(e.target.value);
            setPage(1);
          }}
          aria-label="فیلتر وضعیت مرسوله"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
        >
          {SHIPMENT_STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s ? SHIPMENT_STATUS_META[s]?.label : "همه وضعیت‌ها"}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : shipments.length === 0 ? (
        <EmptyState
          title="مرسوله‌ای یافت نشد"
          description="با تغییر جستجو یا فیلتر دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">سفارش</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">کد رهگیری</th>
                  <th className="px-4 py-3 text-start">تاریخ ارسال</th>
                  <th className="px-4 py-3 text-start">تاریخ تحویل</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shipments.map((s) => {
                  const meta = SHIPMENT_STATUS_META[s.status] ?? { label: s.status, tone: "slate" as const };
                  const isEditing = editingShipmentId === s.id;
                  return (
                    <React.Fragment key={s.id}>
                      <tr className="transition-colors hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">
                          <Link href={`/orders/${s.orderId}`} className="text-indigo-600 hover:underline">
                            {s.orderId.slice(0, 8)}…
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {s.trackingNumber ?? "—"}
                          {(s.carrier || s.method?.carrier) && <span className="mt-1 block font-sans text-[11px] text-slate-400">{shippingCarrierLabel(s.carrier || s.method?.carrier)}</span>}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateFa(s.shippedAt)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateFa(s.deliveredAt)}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => (isEditing ? setEditingShipmentId(null) : startEditShipment(s))}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50"
                          >
                            {isEditing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                            {isEditing ? "انصراف" : "به‌روزرسانی"}
                          </button>
                        </td>
                      </tr>
                      {isEditing ? (
                        <tr className="bg-indigo-50/50">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                value={trackingNumber}
                                onChange={(e) => setTrackingNumber(e.target.value)}
                                placeholder="کد رهگیری"
                                className="w-48 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                              />
                              <select
                                value={newStatus}
                                onChange={(e) => setNewStatus(e.target.value)}
                                aria-label="وضعیت جدید"
                                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
                              >
                                {SHIPMENT_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {SHIPMENT_STATUS_META[s]?.label ?? s}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={updatingShipment}
                                onClick={updateShipment}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
                              >
                                <Save className="h-4 w-4" />
                                {updatingShipment ? "در حال ذخیره…" : "ذخیره"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(shipmentTotal)} مرسوله
            </span>
            <Pagination page={page} totalPages={shipmentTotalPages} onChange={setPage} />
          </div>
        </>
      )}
    </div>
  );
}
