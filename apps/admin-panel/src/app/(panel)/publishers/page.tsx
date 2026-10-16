"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, ExternalLink, Pencil, Trash2, Plus, AlertTriangle, Key, ShieldCheck } from "lucide-react";
import type { Paginated } from "@onito/api-client";
import { useAuth } from "@/context/AuthContext";
import { formatNumberFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, EmptyState, Pagination, Modal, primaryBtn, ghostBtn } from "@/components/ui";
import PublisherEditModal, { PublisherFormData } from "@/components/PublisherEditModal";
import PublisherPermissionsModal from "@/components/PublisherPermissionsModal";

interface PublisherRow {
  id: string;
  slug: string;
  nameFa: string;
  nameEn?: string | null;
  city?: string | null;
  status: string;
  isVerified: boolean;
  sharePercent: number;
  contactPerson?: string | null;
}

const PAGE_SIZE = 10;

export default function PublishersPage() {
  const { api } = useAuth();

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<PublisherRow[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingPublisher, setEditingPublisher] = useState<PublisherFormData | null>(null);

  // Permissions modal state
  const [permissionsTarget, setPermissionsTarget] = useState<PublisherRow | null>(null);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<PublisherRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // What actually happened (deleted vs. moved to «بسته / غیرفعال»).
  const [notice, setNotice] = useState<string | null>(null);

  const fetchPage = useCallback(
    (targetPage: number) => {
      let cancelled = false;
      setLoading(true);
      setError(null);
      api.publishers
        .list({ page: targetPage, pageSize: PAGE_SIZE, search: appliedSearch || undefined })
        .then((res) => {
          const paginated = res as unknown as Paginated<PublisherRow>;
          if (cancelled) return;
          setRows(paginated.data ?? []);
          setTotal(paginated.total ?? 0);
          setTotalPages(Math.max(1, paginated.totalPages ?? 1));
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت ناشران");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => { cancelled = true; };
    },
    [api, appliedSearch]
  );

  useEffect(() => fetchPage(page), [fetchPage, page]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  const handleOpenEdit = async (row: PublisherRow) => {
    try {
      const full = await api.publishers.get(row.id);
      setEditingPublisher(full as unknown as PublisherFormData);
    } catch {
      setEditingPublisher(row as unknown as PublisherFormData);
    }
    setEditModalOpen(true);
  };

  const handleOpenCreate = () => {
    setEditingPublisher(null);
    setEditModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const result = await api.publishers.remove(deleteTarget.id);
      // A publisher with products / campaigns / settlements is only deactivated
      // (its sales history must survive) — say which one happened instead of
      // closing the modal silently, which looked like the button did nothing.
      setNotice(
        result.deactivated
          ? `ناشر «${deleteTarget.nameFa}» دارای محصول، کمپین یا تسویه مالی است؛ بنابراین حذف نشد و به وضعیت «بسته / غیرفعال» منتقل شد و از فروشگاه خارج شد.`
          : `ناشر «${deleteTarget.nameFa}» حذف شد.`
      );
      setDeleteTarget(null);
      fetchPage(page);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "خطا در حذف/غیرفعال‌سازی ناشر");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ناشران</h1>
          <p className="mt-1 text-xs text-slate-500">مدیریت، ویرایش و وضعیت ناشران فروشگاه</p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-purple-700 active:scale-95 transition-all cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>ناشر جدید</span>
        </button>
      </header>

      {notice && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <span className="leading-relaxed">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 rounded-lg px-2 py-0.5 text-amber-700 hover:bg-amber-100 cursor-pointer"
            aria-label="بستن"
          >
            ✕
          </button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={submitSearch} className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="جستجوی نام ناشر…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pe-9 text-sm outline-none transition-colors placeholder:text-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
          />
        </form>
      </div>

      {error ? <ErrorBox message={error} /> : loading ? (
        <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>
      ) : rows.length === 0 ? (
        <EmptyState title="ناشری یافت نشد" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-start text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 text-start">ناشر</th>
                  <th className="px-4 py-3 text-start">شهر</th>
                  <th className="px-4 py-3 text-start">وضعیت</th>
                  <th className="px-4 py-3 text-start">تأیید</th>
                  <th className="px-4 py-3 text-start">سهم٪</th>
                  <th className="px-4 py-3 text-start">تماس</th>
                  <th className="px-4 py-3 text-start">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-slate-50">
                    <td className="max-w-48 px-4 py-3">
                      <div className="truncate font-medium text-slate-900">{row.nameFa}</div>
                      {row.nameEn ? <div dir="ltr" className="mt-0.5 truncate text-[11px] text-slate-400">{row.nameEn}</div> : null}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{row.city ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Badge tone={row.status === "active" ? "green" : row.status === "suspended" ? "red" : "slate"}>
                        {row.status === "active" ? "فعال" : row.status === "suspended" ? "معلق" : "بسته"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {row.isVerified ? <Badge tone="green">تأیید شده</Badge> : <Badge tone="amber">در انتظار</Badge>}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-800">{row.sharePercent}%</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{row.contactPerson ?? "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <Link
                          href={`/publishers/${row.id}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-purple-700 transition-colors hover:bg-purple-50"
                          title="مشاهده جزئیات و رمز عبور پنل ناشر"
                        >
                          <Key className="h-3.5 w-3.5" />
                          <span>رمز پنل</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setPermissionsTarget(row)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-50 cursor-pointer"
                          title="تنظیم مجوزها و دسترسی‌های پنل ناشر"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>مجوزها</span>
                        </button>
                        <Link
                          href={`/publishers/${row.id}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100"
                          title="مشاهده جزئیات"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>جزئیات</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(row)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 cursor-pointer"
                          title="ویرایش ناشر"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>ویرایش</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(row);
                            setDeleteError(null);
                            setNotice(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50 cursor-pointer"
                          title="حذف یا غیرفعال‌سازی"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between mt-4">
            <span className="text-xs text-slate-500">مجموع: {formatNumberFa(total)} ناشر</span>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* Edit / Create Publisher Modal */}
      <PublisherEditModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onSaved={() => fetchPage(page)}
        publisher={editingPublisher}
      />

      {/* Permissions Modal */}
      <PublisherPermissionsModal
        open={permissionsTarget !== null}
        onClose={() => setPermissionsTarget(null)}
        onSaved={() => fetchPage(page)}
        publisher={permissionsTarget}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        title="تأیید حذف یا غیرفعال‌سازی ناشر"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-amber-800 border border-amber-200">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold">آیا از حذف یا بستن ناشر «{deleteTarget?.nameFa}» اطمینان دارید؟</p>
              <p className="text-amber-700">
                اگر این ناشر دارای محصول، کمپین یا تسویه مالی باشد، جهت حفظ تاریخچه فروشگاه حذف نمی‌شود و به وضعیت «بسته / غیرفعال» می‌رود؛ محصولاتش نیز از فروشگاه خارج می‌شوند. فقط ناشری که هیچ سابقه‌ای ندارد به‌طور کامل حذف می‌شود.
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
              {deleteBusy ? "در حال حذف…" : "تأیید و حذف ناشر"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
