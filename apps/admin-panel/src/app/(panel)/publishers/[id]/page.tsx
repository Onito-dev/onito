"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Globe,
  Mail,
  Phone,
  MapPin,
  User,
  Pencil,
  Trash2,
  AlertTriangle,
  Key,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox, Modal, Field, inputCls, primaryBtn, ghostBtn } from "@/components/ui";
import PublisherEditModal, { PublisherFormData } from "@/components/PublisherEditModal";
import PublisherPermissionsModal from "@/components/PublisherPermissionsModal";
import {
  PUBLISHER_PERMISSION_GROUPS,
  DEFAULT_PUBLISHER_PERMISSIONS,
} from "@onito/shared-types";

interface PublisherDetail {
  id: string;
  slug: string;
  nameFa: string;
  nameEn?: string | null;
  descriptionFa?: string | null;
  website?: string | null;
  city?: string | null;
  foundedYear?: number | null;
  isVerified: boolean;
  status: string;
  sharePercent: number;
  bankCardNumber?: string | null;
  bankSheba?: string | null;
  bankAccountHolder?: string | null;
  contactPerson?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  createdAt: string;
  permissions?: string[] | null;
  credentials?: {
    publisherId: string;
    publisherName: string;
    phone: string | null;
    plainPassword: string | null;
    hasPassword: boolean;
    user: {
      id: string;
      phone: string | null;
      displayName: string;
      status: string;
      lastLoginAt: string | null;
    } | null;
  } | null;
}

export default function PublisherDetailPage() {
  const router = useRouter();

  const [id, setId] = useState<string>("");
  useEffect(() => {
    const parts = window.location.pathname.split("/");
    setId(parts[parts.length - 1]);
  }, []);

  const { api } = useAuth();
  const [publisher, setPublisher] = useState<PublisherDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Credentials state
  const [credsModalOpen, setCredsModalOpen] = useState(false);
  const [credPhone, setCredPhone] = useState("");
  const [credPassword, setCredPassword] = useState("");
  const [showPlainPassword, setShowPlainPassword] = useState(false);
  const [showModalPassword, setShowModalPassword] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [credsBusy, setCredsBusy] = useState(false);
  const [credsError, setCredsError] = useState<string | null>(null);

  // Edit modal
  const [editModalOpen, setEditModalOpen] = useState(false);

  // Permissions modal
  const [permissionsModalOpen, setPermissionsModalOpen] = useState(false);

  // Delete modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** Deleted vs. only deactivated — shown as a banner after the action. */
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.publishers
      .get(id)
      .then((res) => {
        if (!cancelled) setPublisher(res as unknown as PublisherDetail);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "خطا در دریافت اطلاعات ناشر");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [api, id]);

  useEffect(() => fetchData(), [fetchData]);

  const handleOpenCredsModal = () => {
    setCredPhone(publisher?.credentials?.phone || publisher?.contactPhone || "");
    setCredPassword(publisher?.credentials?.plainPassword || "");
    setShowModalPassword(true);
    setCredsError(null);
    setCredsModalOpen(true);
  };

  const handleSaveCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publisher) return;
    if (!credPassword.trim() || credPassword.trim().length < 4) {
      setCredsError("رمز عبور باید حداقل ۴ کاراکتر باشد.");
      return;
    }
    setCredsBusy(true);
    setCredsError(null);
    try {
      await api.publishers.updateCredentials(publisher.id, {
        phone: credPhone.trim() || undefined,
        password: credPassword.trim(),
      });
      setCredsModalOpen(false);
      fetchData();
    } catch (err) {
      setCredsError(err instanceof Error ? err.message : "خطا در تنظیم رمز عبور");
    } finally {
      setCredsBusy(false);
    }
  };

  const handleGenerateCredsPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$";
    let pwd = "Onito-";
    for (let i = 0; i < 6; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setCredPassword(pwd);
    setShowModalPassword(true);
  };

  const handleCopyText = (text: string, type: "phone" | "password" | "all") => {
    navigator.clipboard.writeText(text);
    if (type === "phone") {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2000);
    } else if (type === "password") {
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
    } else {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    }
  };

  const loginMessage = `اطلاعات ورود به پنل ناشر اونیتو:\nعنوان ناشر: ${publisher?.nameFa || ""}\nآدرس پنل ناشران: http://localhost:3012\nنام کاربری (شماره موبایل): ${publisher?.credentials?.phone || publisher?.contactPhone || ""}\nرمز عبور: ${publisher?.credentials?.plainPassword || "(رمز تنظیم‌شده)"}`;

  const handleDeleteConfirm = async () => {
    if (!publisher) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const result = await api.publishers.remove(publisher.id);
      if (result.deactivated) {
        // Only deactivated: stay on the page (which now shows «بسته / غیرفعال»)
        // and explain why it was not deleted.
        setDeleteModalOpen(false);
        setDeleteNotice(
          `ناشر دارای محصول، کمپین یا تسویه مالی است؛ بنابراین حذف نشد و به وضعیت «بسته / غیرفعال» منتقل شد.`
        );
        fetchData();
      } else {
        router.push("/publishers");
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "خطا در حذف یا غیرفعال‌سازی ناشر");
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading) return <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>;
  if (error) return <ErrorBox message={error} />;
  if (!publisher) return null;

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/publishers" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50" aria-label="بازگشت">
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{publisher.nameFa}</h1>
            {publisher.nameEn && <div dir="ltr" className="text-xs text-slate-400">{publisher.nameEn}</div>}
            <div className="mt-1 flex items-center gap-2">
              <Badge tone={publisher.status === "active" ? "green" : publisher.status === "suspended" ? "red" : "slate"}>
                {publisher.status === "active" ? "فعال" : publisher.status === "suspended" ? "معلق" : "بسته / غیرفعال"}
              </Badge>
              {publisher.isVerified ? <Badge tone="green">تأیید شده</Badge> : <Badge tone="amber">در انتظار تأیید</Badge>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPermissionsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-700 shadow-xs hover:bg-sky-100 active:scale-95 transition-all cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>مدیریت مجوزها</span>
          </button>
          <button
            type="button"
            onClick={() => setEditModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 shadow-xs hover:bg-blue-100 active:scale-95 transition-all cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>ویرایش ناشر</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDeleteModalOpen(true);
              setDeleteError(null);
              setDeleteNotice(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 shadow-xs hover:bg-rose-100 active:scale-95 transition-all cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>حذف ناشر</span>
          </button>
        </div>
      </header>

      {deleteNotice && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <span className="leading-relaxed">{deleteNotice}</span>
          <button
            type="button"
            onClick={() => setDeleteNotice(null)}
            className="shrink-0 rounded-lg px-2 py-0.5 text-amber-700 hover:bg-amber-100 cursor-pointer"
            aria-label="بستن"
          >
            ✕
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {/* Credentials & Password Card */}
          <section className="rounded-2xl border border-purple-200/90 bg-gradient-to-br from-purple-50/80 via-white to-indigo-50/50 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-600 text-white shadow-xs">
                  <Key className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <span>اطلاعات ورود به پنل ناشر</span>
                    <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                      مشاهده و تغییر رمز عبور
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    مدیر کل دسترسی مستقیم به مشاهده و ویرایش رمز عبور اختصاصی این ناشر دارد.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenCredsModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-purple-700 active:scale-95 transition-all cursor-pointer"
                >
                  <Key className="h-3.5 w-3.5" />
                  <span>{publisher.credentials?.hasPassword ? "تغییر رمز عبور" : "تنظیم رمز جدید"}</span>
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 mt-4 text-sm">
              <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3.5 shadow-2xs">
                <span className="text-xs font-medium text-slate-500 block mb-1">
                  شماره موبایل جهت ورود (نام کاربری)
                </span>
                <div className="flex items-center justify-between">
                  <span dir="ltr" className="font-mono text-sm font-bold text-slate-800">
                    {publisher.credentials?.phone || publisher.contactPhone || "تعریف نشده"}
                  </span>
                  {(publisher.credentials?.phone || publisher.contactPhone) && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          publisher.credentials?.phone || publisher.contactPhone || "",
                          "phone"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                      title="کپی شماره موبایل"
                    >
                      {copiedPhone ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedPhone ? "کپی شد" : "کپی"}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3.5 shadow-2xs">
                <span className="text-xs font-medium text-slate-500 block mb-1">
                  رمز عبور پنل ناشر (مشاهده مدیر کل)
                </span>
                <div className="flex items-center justify-between">
                  {publisher.credentials?.plainPassword ? (
                    <span
                      dir="ltr"
                      className={`font-mono text-sm font-bold ${
                        showPlainPassword ? "text-purple-700 bg-purple-50 px-2 py-0.5 rounded" : "text-slate-800"
                      }`}
                    >
                      {showPlainPassword ? publisher.credentials.plainPassword : "••••••••"}
                    </span>
                  ) : publisher.credentials?.hasPassword ? (
                    <span className="text-xs text-amber-600 font-medium">
                      رمز هش‌شده در سرور موجود است (جهت مشاهده یا ویرایش، «تغییر رمز» را بزنید)
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">رمزی تنظیم نشده است</span>
                  )}

                  <div className="flex items-center gap-1.5">
                    {publisher.credentials?.plainPassword && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowPlainPassword(!showPlainPassword)}
                          className="p-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                          title={showPlainPassword ? "مخفی کردن" : "مشاهده رمز عبور"}
                        >
                          {showPlainPassword ? (
                            <EyeOff className="h-3.5 w-3.5 text-purple-600" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(publisher.credentials!.plainPassword!, "password")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                          title="کپی رمز عبور"
                        >
                          {copiedPassword ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedPassword ? "کپی شد" : "کپی رمز"}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-purple-100/70 pt-3">
              <button
                type="button"
                onClick={() => handleCopyText(loginMessage, "all")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-50 transition-colors cursor-pointer"
              >
                {copiedAll ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedAll ? "مشخصات ورود کپی شد" : "کپی پیام مشخصات ورود (جهت ارسال به ناشر)"}</span>
              </button>

              <a
                href="http://localhost:3012/login"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-purple-700 transition-colors"
              >
                <span>ورود به پنل ناشران</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </section>

          {/* Granular Permissions Overview Card */}
          <section className="rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/70 via-white to-blue-50/40 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white shadow-xs">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>دسترسی‌ها و اختیارات پنل اختصاصی</span>
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                      {(publisher.permissions ?? DEFAULT_PUBLISHER_PERMISSIONS).length} از{" "}
                      {DEFAULT_PUBLISHER_PERMISSIONS.length} دسترسی فعال
                    </span>
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    سطح دسترسی‌های این تولیدکننده در پنل اختصاصی ناشران
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPermissionsModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-bold text-sky-800 shadow-xs hover:bg-sky-100 active:scale-95 transition-all cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>تغییر و ویرایش دسترسی‌ها</span>
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {PUBLISHER_PERMISSION_GROUPS.map((group) => {
                const activePerms = group.permissions.filter((p) =>
                  (publisher.permissions ?? DEFAULT_PUBLISHER_PERMISSIONS).includes(p.slug)
                );
                const hasAny = activePerms.length > 0;
                const isAll = activePerms.length === group.permissions.length;

                return (
                  <div
                    key={group.id}
                    className="rounded-xl border border-slate-200/80 bg-white/90 p-3 shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1 text-xs font-bold text-slate-800">
                      <span>{group.nameFa}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                          isAll
                            ? "bg-emerald-50 text-emerald-700"
                            : hasAny
                            ? "bg-amber-50 text-amber-700"
                            : "bg-slate-100 text-slate-400"
                        }`}
                      >
                        {activePerms.length} / {group.permissions.length}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1 pt-1">
                      {group.permissions.map((p) => {
                        const active = (publisher.permissions ?? DEFAULT_PUBLISHER_PERMISSIONS).includes(
                          p.slug
                        );
                        return (
                          <span
                            key={p.slug}
                            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                              active
                                ? "bg-sky-50 text-sky-800 border border-sky-100"
                                : "bg-slate-50 text-slate-300 line-through"
                            }`}
                            title={p.descriptionFa}
                          >
                            {p.labelFa}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          {publisher.descriptionFa && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">درباره ناشر</h2>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{publisher.descriptionFa}</p>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">اطلاعات مالی</h2>
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-lg bg-slate-50 p-3"><span className="text-xs text-slate-500 block">سهم ناشر</span><span className="font-semibold text-slate-900">{publisher.sharePercent}%</span></div>
              {/* Always render the bank rows, with an explicit «ثبت نشده» state:
                  hiding them made a publisher with no card look like the page
                  was broken, while the storefront cannot take a card-to-card
                  payment without a card number on file. */}
              <div className="rounded-lg bg-slate-50 p-3">
                <span className="text-xs text-slate-500 block">شماره کارت</span>
                {publisher.bankCardNumber ? (
                  <span dir="ltr" className="font-mono text-slate-900">{publisher.bankCardNumber}</span>
                ) : (
                  <span className="text-xs font-semibold text-amber-700">ثبت نشده — پرداخت کارت‌به‌کارت مشتریان غیرفعال است</span>
                )}
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <span className="text-xs text-slate-500 block">صاحب حساب</span>
                {publisher.bankAccountHolder ? (
                  <span className="text-slate-900">{publisher.bankAccountHolder}</span>
                ) : (
                  <span className="text-xs font-semibold text-amber-700">ثبت نشده</span>
                )}
              </div>
              <div className="rounded-lg bg-slate-50 p-3 col-span-2">
                <span className="text-xs text-slate-500 block">شماره شبا</span>
                {publisher.bankSheba ? (
                  <span dir="ltr" className="font-mono text-slate-900 text-xs">{publisher.bankSheba}</span>
                ) : (
                  <span className="text-xs font-semibold text-amber-700">ثبت نشده</span>
                )}
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">اطلاعات تماس</h2>
            <div className="space-y-2 text-sm">
              {publisher.contactPerson && <div className="flex items-center gap-2 text-slate-700"><User className="h-3.5 w-3.5 text-slate-400" />{publisher.contactPerson}</div>}
              {publisher.contactPhone && <div className="flex items-center gap-2 text-slate-700"><Phone className="h-3.5 w-3.5 text-slate-400" /><span dir="ltr">{publisher.contactPhone}</span></div>}
              {publisher.contactEmail && <div className="flex items-center gap-2 text-slate-700"><Mail className="h-3.5 w-3.5 text-slate-400" />{publisher.contactEmail}</div>}
              {publisher.city && <div className="flex items-center gap-2 text-slate-700"><MapPin className="h-3.5 w-3.5 text-slate-400" />{publisher.city}</div>}
              {publisher.website && <div className="flex items-center gap-2 text-slate-700"><Globe className="h-3.5 w-3.5 text-slate-400" /><a href={publisher.website} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline" dir="ltr">{publisher.website}</a></div>}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">اطلاعات</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">تاریخ عضویت</span><span className="text-slate-800">{formatDateFa(publisher.createdAt)}</span></div>
              {publisher.foundedYear && <div className="flex justify-between"><span className="text-slate-500">سال تأسیس</span><span className="text-slate-800">{publisher.foundedYear}</span></div>}
            </div>
          </section>
        </div>
      </div>

      {/* Edit Publisher Modal */}
      <PublisherEditModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onSaved={fetchData}
        publisher={publisher as unknown as PublisherFormData}
      />

      {/* Granular Permissions Modal */}
      <PublisherPermissionsModal
        open={permissionsModalOpen}
        onClose={() => setPermissionsModalOpen(false)}
        onSaved={fetchData}
        publisher={publisher}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        onClose={() => !deleteBusy && setDeleteModalOpen(false)}
        title="تأیید حذف یا غیرفعال‌سازی ناشر"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-amber-800 border border-amber-200">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold">آیا از حذف یا بستن ناشر «{publisher.nameFa}» اطمینان دارید؟</p>
              <p className="text-amber-700">
                اگر این ناشر دارای محصول، کمپین یا تسویه مالی باشد، وضعیت آن به «بسته / غیرفعال» تغییر می‌یابد تا آرشیو فروش حفظ شود و محصولاتش از فروشگاه خارج می‌شوند. فقط ناشری که هیچ سابقه‌ای ندارد به‌طور کامل حذف می‌شود.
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
              onClick={() => setDeleteModalOpen(false)}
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
              {deleteBusy ? "در حال انجام…" : "تأیید و حذف ناشر"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Set/Change Credentials Modal */}
      <Modal
        open={credsModalOpen}
        onClose={() => !credsBusy && setCredsModalOpen(false)}
        title={
          publisher.credentials?.hasPassword
            ? `تغییر رمز عبور پنل ناشر: ${publisher.nameFa}`
            : `تنظیم مشخصات ورود و رمز عبور: ${publisher.nameFa}`
        }
      >
        <form onSubmit={handleSaveCreds} className="space-y-4">
          <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-3 text-xs text-purple-900">
            <div className="flex items-center gap-1.5 font-bold mb-1 text-purple-950">
              <ShieldCheck className="h-4 w-4 text-purple-700" />
              <span>دسترسی اختصاصی مدیریت کل</span>
            </div>
            <p className="text-purple-800/90 leading-relaxed">
              با ثبت این فرم، کاربر مربوطه در پایگاه‌داده ایجاد یا به‌روزرسانی شده و رمز عبور در پنل ادمین جهت مشاهده شما ذخیره می‌گردد. ناشر می‌تواند بلافاصله با این شماره و رمز جدید وارد پنل خود شود.
            </p>
          </div>

          <Field label="شماره موبایل جهت ورود (نام کاربری) *">
            <input
              dir="ltr"
              type="tel"
              required
              className={inputCls}
              value={credPhone}
              onChange={(e) => setCredPhone(e.target.value)}
              placeholder="0912..."
            />
          </Field>

          <Field label="رمز عبور جدید پنل ناشر *">
            <div className="relative">
              <input
                dir="ltr"
                type={showModalPassword ? "text" : "password"}
                required
                className={`${inputCls} pl-10 font-mono`}
                value={credPassword}
                onChange={(e) => setCredPassword(e.target.value)}
                placeholder="حداقل ۴ کاراکتر"
              />
              <button
                type="button"
                onClick={() => setShowModalPassword(!showModalPassword)}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-purple-700 transition-colors cursor-pointer"
                title={showModalPassword ? "مخفی کردن" : "مشاهده رمز"}
              >
                {showModalPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handleGenerateCredsPassword}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-300 bg-white px-2.5 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-50 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>تولید خودکار رمز امن</span>
            </button>

            {credPassword && (
              <button
                type="button"
                onClick={() => handleCopyText(credPassword, "password")}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-purple-700 transition-colors cursor-pointer"
              >
                {copiedPassword ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedPassword ? "کپی شد" : "کپی این رمز"}</span>
              </button>
            )}
          </div>

          {credsError && (
            <p className="rounded-lg bg-red-50 p-2 text-xs text-red-600">{credsError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={credsBusy}
              onClick={() => setCredsModalOpen(false)}
              className={ghostBtn}
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={credsBusy}
              className={primaryBtn}
            >
              {credsBusy ? "در حال ذخیره…" : "ذخیره و اعمال رمز عبور"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
