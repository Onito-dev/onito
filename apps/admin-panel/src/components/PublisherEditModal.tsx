"use client";

import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Key, Copy, Check, RefreshCw, ShieldCheck, CheckSquare, Square, SlidersHorizontal } from "lucide-react";
import { Modal, Field, inputCls, primaryBtn, ghostBtn } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import {
  PUBLISHER_PERMISSION_GROUPS,
  DEFAULT_PUBLISHER_PERMISSIONS,
} from "@onito/shared-types";

export interface PublisherFormData {
  id?: string;
  nameFa: string;
  nameEn?: string | null;
  slug: string;
  city?: string | null;
  foundedYear?: number | null;
  website?: string | null;
  status: string;
  isVerified: boolean;
  sharePercent: number;
  contactPerson?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  bankCardNumber?: string | null;
  bankSheba?: string | null;
  bankAccountHolder?: string | null;
  descriptionFa?: string | null;
  permissions?: string[] | null;
  credentials?: {
    phone?: string | null;
    plainPassword?: string | null;
    hasPassword?: boolean;
  } | null;
}

interface PublisherEditModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  publisher: PublisherFormData | null;
}

export default function PublisherEditModal({
  open,
  onClose,
  onSaved,
  publisher,
}: PublisherEditModalProps) {
  const { api } = useAuth();

  const [form, setForm] = useState<PublisherFormData>({
    nameFa: "",
    nameEn: "",
    slug: "",
    city: "",
    foundedYear: undefined,
    website: "",
    status: "active",
    isVerified: false,
    sharePercent: 70,
    contactPerson: "",
    contactPhone: "",
    contactEmail: "",
    bankCardNumber: "",
    bankSheba: "",
    bankAccountHolder: "",
    descriptionFa: "",
  });

  const [panelPhone, setPanelPhone] = useState("");
  const [panelPassword, setPanelPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(
    DEFAULT_PUBLISHER_PERMISSIONS
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (publisher) {
      setForm({
        id: publisher.id,
        nameFa: publisher.nameFa || "",
        nameEn: publisher.nameEn || "",
        slug: publisher.slug || "",
        city: publisher.city || "",
        foundedYear: publisher.foundedYear ?? undefined,
        website: publisher.website || "",
        status: publisher.status || "active",
        isVerified: Boolean(publisher.isVerified),
        sharePercent: publisher.sharePercent ?? 70,
        contactPerson: publisher.contactPerson || "",
        contactPhone: publisher.contactPhone || "",
        contactEmail: publisher.contactEmail || "",
        bankCardNumber: publisher.bankCardNumber || "",
        bankSheba: publisher.bankSheba || "",
        bankAccountHolder: publisher.bankAccountHolder || "",
        descriptionFa: publisher.descriptionFa || "",
      });

      if (Array.isArray(publisher.permissions)) {
        setSelectedPermissions(publisher.permissions);
      } else {
        setSelectedPermissions(DEFAULT_PUBLISHER_PERMISSIONS);
      }

      if (publisher.id) {
        api.publishers
          .getCredentials(publisher.id)
          .then((creds) => {
            setPanelPhone(creds.phone || publisher.contactPhone || "");
            setPanelPassword(creds.plainPassword || "");
          })
          .catch(() => {
            setPanelPhone(publisher.contactPhone || "");
            setPanelPassword("");
          });

        api.publishers
          .get(publisher.id)
          .then((pub) => {
            if (Array.isArray(pub.permissions)) {
              setSelectedPermissions(pub.permissions);
            }
          })
          .catch(() => {});
      }
    } else {
      setPanelPhone("");
      setPanelPassword("");
      setSelectedPermissions(DEFAULT_PUBLISHER_PERMISSIONS);
    }
    setError(null);
  }, [publisher, open, api]);

  const handleGeneratePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$";
    let pwd = "Onito-";
    for (let i = 0; i < 6; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPanelPassword(pwd);
    setShowPassword(true);
  };

  const handleCopyPassword = () => {
    if (!panelPassword) return;
    navigator.clipboard.writeText(panelPassword);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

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

  const selectAllPermissions = () => {
    setSelectedPermissions(
      PUBLISHER_PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.slug))
    );
  };

  const resetDefaultPermissions = () => {
    setSelectedPermissions(DEFAULT_PUBLISHER_PERMISSIONS);
  };

  const clearAllPermissions = () => {
    setSelectedPermissions([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameFa.trim()) {
      setError("نام فارسی ناشر الزامی است.");
      return;
    }
    if (!form.slug.trim()) {
      setError("اسلاگ (شناسه انگلیسی) ناشر الزامی است.");
      return;
    }

    setBusy(true);
    setError(null);

    const payload: Record<string, unknown> = {
      nameFa: form.nameFa.trim(),
      nameEn: form.nameEn?.trim() || null,
      slug: form.slug.trim(),
      city: form.city?.trim() || null,
      foundedYear: form.foundedYear ? Number(form.foundedYear) : null,
      website: form.website?.trim() || null,
      status: form.status,
      isVerified: form.isVerified,
      sharePercent: Number(form.sharePercent),
      contactPerson: form.contactPerson?.trim() || null,
      contactPhone: form.contactPhone?.trim() || null,
      contactEmail: form.contactEmail?.trim() || null,
      bankCardNumber: form.bankCardNumber?.trim() || null,
      bankSheba: form.bankSheba?.trim() || null,
      bankAccountHolder: form.bankAccountHolder?.trim() || null,
      descriptionFa: form.descriptionFa?.trim() || null,
      permissions: selectedPermissions,
    };

    const hasPwd = Boolean(panelPassword.trim());
    const hasPhone = Boolean(panelPhone.trim());
    if (hasPwd) payload.panelPassword = panelPassword.trim();
    if (hasPhone) payload.panelPhone = panelPhone.trim();

    try {
      let savedId = publisher?.id;
      if (publisher?.id) {
        await api.publishers.update(publisher.id, payload);
      } else {
        const created = await api.publishers.create(payload as any);
        savedId = created.id;
        if ((hasPwd || hasPhone) && savedId) {
          await api.publishers.updateCredentials(savedId, {
            password: hasPwd ? panelPassword.trim() : undefined,
            phone: hasPhone ? panelPhone.trim() : undefined,
          });
        }
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ذخیره ناشر");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={publisher?.id ? `ویرایش ناشر: ${publisher.nameFa}` : "ناشر جدید"}
      wide
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="نام فارسی ناشر *">
            <input
              className={inputCls}
              value={form.nameFa}
              onChange={(e) => setForm({ ...form, nameFa: e.target.value })}
              required
            />
          </Field>
          <Field label="نام انگلیسی">
            <input
              dir="ltr"
              className={inputCls}
              value={form.nameEn || ""}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
            />
          </Field>
          <Field label="شناسه انگلیسی URL (اسلاg) *">
            <input
              dir="ltr"
              className={inputCls}
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
              required
            />
          </Field>
          <Field label="شهر">
            <input
              className={inputCls}
              value={form.city || ""}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </Field>
          <Field label="درصد سهم ناشر (٪)">
            <input
              type="number"
              min={0}
              max={100}
              className={inputCls}
              value={form.sharePercent}
              onChange={(e) => setForm({ ...form, sharePercent: Number(e.target.value) })}
            />
          </Field>
          <Field label="وضعیت">
            <select
              className={inputCls}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="active">فعال</option>
              <option value="suspended">معلق</option>
              <option value="closed">بسته / غیرفعال</option>
            </select>
          </Field>
          <Field label="تأییدیه هویت">
            <label className="flex items-center gap-2 mt-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isVerified}
                onChange={(e) => setForm({ ...form, isVerified: e.target.checked })}
                className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 h-4 w-4"
              />
              <span>ناشر تأیید هویت شده است</span>
            </label>
          </Field>
          <Field label="وب‌سایت">
            <input
              dir="ltr"
              className={inputCls}
              value={form.website || ""}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              placeholder="https://example.com"
            />
          </Field>
        </div>

        <div className="border-t border-slate-100 pt-3">
          <h4 className="text-xs font-bold text-slate-800 mb-2">اطلاعات تماس</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="شخص رابط / مدیر">
              <input
                className={inputCls}
                value={form.contactPerson || ""}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              />
            </Field>
            <Field label="شماره تماس">
              <input
                dir="ltr"
                className={inputCls}
                value={form.contactPhone || ""}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              />
            </Field>
            <Field label="ایمیل">
              <input
                dir="ltr"
                type="email"
                className={inputCls}
                value={form.contactEmail || ""}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              />
            </Field>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3">
          <h4 className="text-xs font-bold text-slate-800 mb-2">اطلاعات مالی و تسویه</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="شماره کارت">
              <input
                dir="ltr"
                className={inputCls}
                value={form.bankCardNumber || ""}
                onChange={(e) => setForm({ ...form, bankCardNumber: e.target.value })}
              />
            </Field>
            <Field label="نام صاحب حساب">
              <input
                className={inputCls}
                value={form.bankAccountHolder || ""}
                onChange={(e) => setForm({ ...form, bankAccountHolder: e.target.value })}
              />
            </Field>
            <Field label="شماره شبا (با IR)">
              <input
                dir="ltr"
                className={inputCls}
                value={form.bankSheba || ""}
                onChange={(e) => setForm({ ...form, bankSheba: e.target.value })}
              />
            </Field>
          </div>
        </div>

        <div className="rounded-xl border border-purple-200 bg-gradient-to-br from-purple-50/70 to-indigo-50/40 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-600 text-white shadow-xs">
                <Key className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-800">
                  اطلاعات ورود به پنل ناشر و رمز عبور
                </h4>
                <p className="text-[11px] text-slate-500">
                  مدیر کل می‌تواند نام کاربری و رمز ورود این ناشر را مشاهده و ویرایش کند.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleGeneratePassword}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-300 bg-white px-2.5 py-1 text-[11px] font-medium text-purple-700 hover:bg-purple-50 transition-colors shadow-2xs cursor-pointer"
              title="تولید رمز تصادفی جدید"
            >
              <RefreshCw className="h-3 w-3" />
              <span>تولید رمز تصادفی</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="شماره موبایل ورود (نام کاربری)">
              <input
                dir="ltr"
                type="tel"
                placeholder="0912..."
                className={inputCls}
                value={panelPhone}
                onChange={(e) => setPanelPhone(e.target.value)}
              />
            </Field>

            <Field label="رمز عبور پنل ناشر (قابل مشاهده توسط مدیر کل)">
              <div className="relative">
                <input
                  dir="ltr"
                  type={showPassword ? "text" : "password"}
                  placeholder={
                    publisher?.id
                      ? "رمز عبور ناشر (جهت تغییر، مقدار جدید بنویسید)"
                      : "رمز عبور دلخواه (حداقل ۴ کاراکتر)"
                  }
                  className={`${inputCls} pl-16 font-mono text-sm`}
                  value={panelPassword}
                  onChange={(e) => setPanelPassword(e.target.value)}
                />
                <div className="absolute left-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1 text-slate-400">
                  {panelPassword && (
                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="p-1 hover:text-purple-700 transition-colors cursor-pointer"
                      title="کپی رمز"
                    >
                      {copiedPassword ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="p-1 hover:text-slate-700 transition-colors cursor-pointer"
                    title={showPassword ? "مخفی کردن" : "مشاهده رمز عبور"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5 text-purple-600" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </Field>
          </div>
        </div>

        {/* Granular Publisher Permissions */}
        <div className="rounded-xl border border-sky-200 bg-gradient-to-br from-sky-50/70 via-white to-blue-50/40 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-600 text-white shadow-xs">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-slate-800">
                    دسترسی‌ها و اختیارات پنل اختصاصی ناشر
                  </h4>
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                    {selectedPermissions.length} از {DEFAULT_PUBLISHER_PERMISSIONS.length} دسترسی فعال
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  می‌توانید اختیارات و دسترسی‌های این تولیدکننده را به صورت مجزا فعال یا غیرفعال کنید.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={selectAllPermissions}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              >
                <CheckSquare className="h-3 w-3 text-sky-600" />
                <span>انتخاب همه</span>
              </button>
              <button
                type="button"
                onClick={resetDefaultPermissions}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              >
                <SlidersHorizontal className="h-3 w-3 text-emerald-600" />
                <span>پیش‌فرض</span>
              </button>
              <button
                type="button"
                onClick={clearAllPermissions}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              >
                <Square className="h-3 w-3 text-slate-400" />
                <span>لغو همه</span>
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {PUBLISHER_PERMISSION_GROUPS.map((group) => {
              const groupSlugs = group.permissions.map((p) => p.slug);
              const activeCount = groupSlugs.filter((s) => selectedPermissions.includes(s)).length;
              const allChecked = activeCount === groupSlugs.length;
              const someChecked = activeCount > 0 && !allChecked;

              return (
                <div
                  key={group.id}
                  className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-slate-800">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        ref={(el) => {
                          if (el) el.indeterminate = someChecked;
                        }}
                        onChange={() => toggleGroup(groupSlugs)}
                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 h-4 w-4"
                      />
                      <span>{group.nameFa}</span>
                    </label>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {activeCount} / {groupSlugs.length}
                    </span>
                  </div>

                  <div className="space-y-1.5 pr-1">
                    {group.permissions.map((perm) => {
                      const isChecked = selectedPermissions.includes(perm.slug);
                      return (
                        <label
                          key={perm.slug}
                          className={`flex items-start gap-2 p-1.5 rounded-lg border transition-colors cursor-pointer ${
                            isChecked
                              ? "bg-sky-50/50 border-sky-100 text-slate-900"
                              : "bg-slate-50/40 border-transparent text-slate-500 hover:bg-slate-100/50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => togglePermission(perm.slug)}
                            className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500 h-3.5 w-3.5 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-medium leading-tight">
                                {perm.labelFa}
                              </span>
                              <span dir="ltr" className="text-[9px] font-mono text-slate-400">
                                {perm.slug}
                              </span>
                            </div>
                            {perm.descriptionFa && (
                              <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">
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
        </div>

        <div className="border-t border-slate-100 pt-3">
          <Field label="درباره ناشر / توضیحات">
            <textarea
              rows={3}
              className={inputCls}
              value={form.descriptionFa || ""}
              onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })}
            />
          </Field>
        </div>

        {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600">{error}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className={ghostBtn}>
            انصراف
          </button>
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "در حال ذخیره…" : "ذخیره تغییرات"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
