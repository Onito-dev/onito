"use client";

import React, { useEffect, useState } from "react";
import {
  ShieldCheck,
  CheckSquare,
  Square,
  SlidersHorizontal,
  Check,
  AlertCircle,
} from "lucide-react";
import { Modal, Spinner, primaryBtn, ghostBtn } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import {
  PUBLISHER_PERMISSION_GROUPS,
  DEFAULT_PUBLISHER_PERMISSIONS,
} from "@onito/shared-types";

export interface PublisherPermissionsModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (updatedPermissions: string[]) => void;
  publisher: {
    id: string;
    nameFa: string;
    permissions?: string[] | null;
  } | null;
}

export default function PublisherPermissionsModal({
  open,
  onClose,
  onSaved,
  publisher,
}: PublisherPermissionsModalProps) {
  const { api } = useAuth();

  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(
    DEFAULT_PUBLISHER_PERMISSIONS
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !publisher) return;

    setError(null);

    // Initial fill from prop
    if (Array.isArray(publisher.permissions)) {
      setSelectedPermissions(publisher.permissions);
    } else {
      setSelectedPermissions(DEFAULT_PUBLISHER_PERMISSIONS);
    }

    // Always fetch latest state from server
    if (publisher.id) {
      setLoading(true);
      api.publishers
        .get(publisher.id)
        .then((pub) => {
          if (Array.isArray(pub.permissions)) {
            setSelectedPermissions(pub.permissions);
          } else {
            setSelectedPermissions(DEFAULT_PUBLISHER_PERMISSIONS);
          }
        })
        .catch(() => {
          // If fetch fails, keep prop state
        })
        .finally(() => setLoading(false));
    }
  }, [open, publisher, api]);

  const togglePermission = (slug: string) => {
    setSelectedPermissions((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const toggleGroup = (groupSlugs: string[]) => {
    const allSelected = groupSlugs.every((s) => selectedPermissions.includes(s));
    if (allSelected) {
      setSelectedPermissions((prev) => prev.filter((s) => !groupSlugs.includes(s)));
    } else {
      setSelectedPermissions((prev) => [...new Set([...prev, ...groupSlugs])]);
    }
  };

  const selectAll = () => {
    setSelectedPermissions(
      PUBLISHER_PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.slug))
    );
  };

  const resetDefault = () => {
    setSelectedPermissions(DEFAULT_PUBLISHER_PERMISSIONS);
  };

  const clearAll = () => {
    setSelectedPermissions([]);
  };

  const handleSave = async () => {
    if (!publisher?.id) return;
    setSaving(true);
    setError(null);

    try {
      await api.publishers.update(publisher.id, {
        permissions: selectedPermissions,
      });
      onSaved(selectedPermissions);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ذخیره دسترسی‌های ناشر");
    } finally {
      setSaving(false);
    }
  };

  if (!publisher) return null;

  const totalPossible = DEFAULT_PUBLISHER_PERMISSIONS.length;
  const activeCount = selectedPermissions.length;

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={`تنظیم دسترسی‌های ناشر: ${publisher.nameFa}`}
      wide
    >
      <div className="space-y-4">
        {/* Header / Summary Card */}
        <div className="rounded-xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-blue-50/50 p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-white shadow-xs">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    دسترسی‌های پنل اختصاصی ناشر
                  </h4>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                      activeCount === totalPossible
                        ? "bg-emerald-100 text-emerald-800"
                        : activeCount === 0
                        ? "bg-rose-100 text-rose-800"
                        : "bg-sky-100 text-sky-800"
                    }`}
                  >
                    {activeCount} از {totalPossible} دسترسی فعال
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  هر دسترسی غیرفعال شود، منو و بخش مربوطه برای مدیر این انتشارات مخفی و مسدود خواهد شد.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={selectAll}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer font-medium"
              >
                <CheckSquare className="h-3.5 w-3.5 text-sky-600" />
                <span>انتخاب همه</span>
              </button>
              <button
                type="button"
                onClick={resetDefault}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer font-medium"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-600" />
                <span>پیش‌فرض</span>
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer font-medium"
              >
                <Square className="h-3.5 w-3.5 text-slate-400" />
                <span>لغو همه</span>
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Spinner className="h-6 w-6 text-sky-600" />
            <span className="ms-2 text-xs text-slate-500">در حال دریافت وضعیت فعلی مجوزها…</span>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {PUBLISHER_PERMISSION_GROUPS.map((group) => {
              const groupSlugs = group.permissions.map((p) => p.slug);
              const groupActiveCount = groupSlugs.filter((s) =>
                selectedPermissions.includes(s)
              ).length;
              const allChecked = groupActiveCount === groupSlugs.length;
              const someChecked = groupActiveCount > 0 && !allChecked;

              return (
                <div
                  key={group.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-slate-800">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = someChecked;
                        }}
                        onChange={() => toggleGroup(groupSlugs)}
                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 h-4 w-4 cursor-pointer"
                      />
                      <span>{group.nameFa}</span>
                    </label>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        allChecked
                          ? "bg-emerald-50 text-emerald-700"
                          : someChecked
                          ? "bg-amber-50 text-amber-700"
                          : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {groupActiveCount} / {groupSlugs.length}
                    </span>
                  </div>

                  <div className="space-y-1.5 pr-0.5">
                    {group.permissions.map((perm) => {
                      const isChecked = selectedPermissions.includes(perm.slug);
                      return (
                        <label
                          key={perm.slug}
                          className={`flex items-start gap-2.5 rounded-lg border p-2 cursor-pointer transition-colors ${
                            isChecked
                              ? "border-sky-200 bg-sky-50/60 text-slate-900"
                              : "border-slate-100 bg-slate-50/40 text-slate-400 hover:bg-slate-50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => togglePermission(perm.slug)}
                            className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 h-3.5 w-3.5 shrink-0 cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold leading-tight">
                              {perm.labelFa}
                            </div>
                            {perm.descriptionFa && (
                              <p className="mt-0.5 text-[10px] text-slate-500 leading-snug">
                                {perm.descriptionFa}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-lg bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className={ghostBtn}
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <>
                <Spinner className="h-4 w-4 text-white" />
                <span>در حال ذخیره…</span>
              </>
            ) : (
              <>
                <Check className="h-4 w-4" />
                <span>ذخیره مجوزها</span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}
