"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, ExternalLink, Pencil, Trash2, XCircle, AlertTriangle, Plus } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import InstallmentReceiptActions, { type PendingInstallmentReceipt } from "@/components/InstallmentReceiptActions";
import {
  formatToman,
  formatDateFa,
  formatNumberFa,
  statusMeta,
  ORDER_STATUS,
  PAYMENT_STATUS,
} from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination, Modal, ghostBtn, primaryBtn } from "@/components/ui";
import OrderEditModal, { OrderEditData } from "@/components/OrderEditModal";

/** Row shape returned by GET /v1/orders (list projection). */
interface OrderRow {
  id: string;
  orderNumber: string;
  finalPayableToman: number;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  createdAt: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  customer?: {
    user?: { displayName?: string | null; phone?: string | null };
  } | null;
  _count?: { items: number };
  installments?: PendingInstallmentReceipt[];
}

const PAGE_SIZE = 10;

const ORDER_STATUS_OPTIONS = [
  "",
  "pending_payment",
  "in_review",
  "processing",
  "preparing",
  "ready_to_ship",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
];

const PAYMENT_STATUS_OPTIONS = [
  "",
  "pending",
  "under_review",
  "receipt_uploaded",
  "verified_paid",
  "partially_paid",
  "failed",
  "refunded",
];

export default function OrdersPage() {
  const { api, me } = useAuth();
  const canCreate = Boolean(me?.roles.some(role => ["admin", "super_admin"].includes(role)) ||
    me?.permissions.includes("orders.create"));

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<OrderRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderEditData | null>(null);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<OrderRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const isTorobCancellation = deleteTarget?.paymentMethod === "torob_pay";
  const torobCancelLabel = deleteTarget?.paymentStatus === "paid" ? "لغو و استرداد وجه" : "لغو سفارش ترب‌پی";

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.orders
        .list({
          page: targetPage,
          pageSize: PAGE_SIZE,
          search: appliedSearch || undefined,
          orderStatus: orderStatus || undefined,
          paymentStatus: paymentStatus || undefined,
        })
        .then((res) => {
          const paginated = res as unknown as Paginated<OrderRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(
              err instanceof Error ? err.message : "خطا در دریافت سفارش‌ها"
            );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    },
    [api, appliedSearch, orderStatus, paymentStatus]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function changeFilter(setter: (v: string) => void) {
    return (e: React.ChangeEvent<HTMLSelectElement>) => {
      setter(e.target.value);
      setPage(1);
    };
  }

  const handleOpenEdit = async (row: OrderRow) => {
    try {
      const full = await api.orders.get(row.id);
      setEditingOrder(full as unknown as OrderEditData);
    } catch {
      setEditingOrder(row as unknown as OrderEditData);
    }
    setEditModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.orders.remove(deleteTarget.id);
      setDeleteTarget(null);
      fetchPage(page);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "خطا در حذف یا لغو سفارش");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">سفارش‌ها</h1>
        <p className="mt-1 text-xs text-slate-500">
          پیگیری، ویرایش و مدیریت سفارش‌های مشتریان
        </p>
      </header>

      {canCreate && (
        <Link href="/orders/new" className={`${primaryBtn} mb-4 inline-flex items-center gap-2`}>
          <Plus className="h-4 w-4" /> ثبت سفارش جدید
        </Link>
      )}

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجو با شماره سفارش، نام یا موبایل گیرنده…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
          />
        </form>

        <select
          value={orderStatus}
          onChange={changeFilter(setOrderStatus)}
          aria-label="فیلتر وضعیت سفارش"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-purple-500"
        >
          {ORDER_STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt ? statusMeta(ORDER_STATUS, opt).label : "همه وضعیت سفارش‌ها"}
            </option>
          ))}
        </select>

        <select
          value={paymentStatus}
          onChange={changeFilter(setPaymentStatus)}
          aria-label="فیلتر وضعیت پرداخت"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-purple-500"
        >
          {PAYMENT_STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt
                ? statusMeta(PAYMENT_STATUS, opt).label
                : "همه وضعیت‌های پرداخت"}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <ErrorBox message={error} />
      ) : loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="سفارشی یافت نشد"
          description="با تغییر فیلترها یا جستجو دوباره تلاش کنید."
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">شماره سفارش</th>
                  <th className="px-4 py-3 text-start">مشتری</th>
                  <th className="px-4 py-3 text-start">گیرنده</th>
                  <th className="px-4 py-3 text-start">اقلام</th>
                  <th className="px-4 py-3 text-start">مبلغ</th>
                  <th className="px-4 py-3 text-start">پرداخت</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تاریخ</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const customerName =
                    row.customer?.user?.displayName ?? row.recipientName ?? "—";
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-slate-50"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-slate-900" dir="ltr">
                        {row.orderNumber}
                      </td>
                      <td className="max-w-44 px-4 py-3">
                        <div className="truncate text-slate-700">
                          {customerName}
                        </div>
                        {row.customer?.user?.phone ? (
                          <div
                            dir="ltr"
                            className="mt-0.5 truncate text-[11px] text-slate-400"
                          >
                            {row.customer.user.phone}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {row.recipientName ?? "—"}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {formatNumberFa(row._count?.items ?? 0)} قلم
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums font-medium text-slate-900">
                        {formatToman(row.finalPayableToman)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={statusMeta(PAYMENT_STATUS, row.paymentStatus).tone}
                        >
                          {statusMeta(PAYMENT_STATUS, row.paymentStatus).label}
                        </Badge>
                        <InstallmentReceiptActions
                          installments={row.installments ?? []}
                          onVerified={() => {
                            // Update this order's summary without unmounting the list.
                            api.orders.get(row.id).then((updated) => {
                              setRows((prev) => prev.map((item) => item.id === row.id
                                ? { ...item, paymentStatus: updated.paymentStatus, orderStatus: updated.orderStatus }
                                : item));
                            }).catch(() => undefined);
                          }}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusMeta(ORDER_STATUS, row.orderStatus).tone}>
                          {statusMeta(ORDER_STATUS, row.orderStatus).label}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                        {formatDateFa(row.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <Link
                            href={`/orders/${row.id}`}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-purple-700 transition-colors hover:bg-purple-50"
                            title="مشاهده جزئیات کامل"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>جزئیات</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(row)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 cursor-pointer"
                            title="ویرایش مشخصات سفارش"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>ویرایش</span>
                          </button>
                          {(row.paymentMethod !== "torob_pay" || !["cancelled", "refunded"].includes(row.orderStatus)) && <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(row);
                              setDeleteError(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50 cursor-pointer"
                            title={row.paymentMethod === "torob_pay" ? "لغو سفارش ترب‌پی" : "حذف یا لغو سفارش"}
                          >
                            {row.paymentMethod === "torob_pay" ? <XCircle className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                            <span>{row.paymentMethod === "torob_pay" ? "لغو" : "حذف"}</span>
                          </button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between mt-4">
            <span className="text-xs text-slate-500">
              مجموع: {formatNumberFa(total)} سفارش
            </span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Edit Order Modal */}
      <OrderEditModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onSaved={() => fetchPage(page)}
        order={editingOrder}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        title={isTorobCancellation ? torobCancelLabel : "تأیید حذف یا لغو سفارش"}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-amber-800 border border-amber-200">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold">
                {isTorobCancellation
                  ? `سفارش شماره «${deleteTarget?.orderNumber}» لغو شود؟`
                  : `آیا از حذف یا لغو سفارش شماره «${deleteTarget?.orderNumber}» اطمینان دارید؟`}
              </p>
              <p className="text-amber-700">
                {isTorobCancellation
                  ? "در صورت پرداخت موفق، وجه از طریق ترب‌پی مسترد می‌شود. سابقهٔ سفارش در پنل حفظ می‌شود."
                  : "اگر برای این سفارش پرداخت موفق یا مرسوله ثبت شده باشد، جهت حفظ انطباق مالی وضعیت سفارش به «لغو شده» تغییر می‌یابد و بایگانی می‌شود."}
              </p>
            </div>
          </div>

          {deleteError && (
            <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600">{deleteError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={deleteBusy}
              onClick={() => setDeleteTarget(null)}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={deleteBusy}
              onClick={handleDeleteConfirm}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {deleteBusy ? "در حال انجام…" : isTorobCancellation ? torobCancelLabel : "تأیید و حذف سفارش"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
