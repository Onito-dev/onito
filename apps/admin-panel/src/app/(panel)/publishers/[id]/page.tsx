"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Globe, Mail, Phone, MapPin, User } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { formatToman, formatDateFa } from "@/lib/format";
import { Badge, Spinner, ErrorBox } from "@/components/ui";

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
}

export default function PublisherDetailPage() {
  // Read id from URL to avoid hook ordering issues
  const [id, setId] = useState<string>("");
  useEffect(() => {
    const parts = window.location.pathname.split("/");
    setId(parts[parts.length - 1]);
  }, []);

  const { api } = useAuth();
  const [publisher, setPublisher] = useState<PublisherDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  if (loading) return <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>;
  if (error) return <ErrorBox message={error} />;
  if (!publisher) return null;

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex items-center gap-3">
        <Link href="/publishers" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50" aria-label="بازگشت">
          <ArrowRight className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">{publisher.nameFa}</h1>
          {publisher.nameEn && <div dir="ltr" className="text-xs text-slate-400">{publisher.nameEn}</div>}
          <div className="mt-1 flex items-center gap-2">
            <Badge tone={publisher.status === "active" ? "green" : "red"}>{publisher.status === "active" ? "فعال" : publisher.status}</Badge>
            {publisher.isVerified ? <Badge tone="green">تأیید شده</Badge> : <Badge tone="amber">در انتظار تأیید</Badge>}
          </div>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-4">
          {publisher.descriptionFa && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">درباره ناشر</h2>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{publisher.descriptionFa}</p>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">اطلاعات مالی</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-slate-50 p-3"><span className="text-xs text-slate-500 block">سهم ناشر</span><span className="font-semibold text-slate-900">{publisher.sharePercent}%</span></div>
              {publisher.bankCardNumber && <div className="rounded-lg bg-slate-50 p-3"><span className="text-xs text-slate-500 block">شماره کارت</span><span dir="ltr" className="font-mono text-slate-900">{publisher.bankCardNumber}</span></div>}
              {publisher.bankAccountHolder && <div className="rounded-lg bg-slate-50 p-3"><span className="text-xs text-slate-500 block">صاحب حساب</span><span className="text-slate-900">{publisher.bankAccountHolder}</span></div>}
              {publisher.bankSheba && <div className="rounded-lg bg-slate-50 p-3 col-span-2"><span className="text-xs text-slate-500 block">شماره شبا</span><span dir="ltr" className="font-mono text-slate-900 text-xs">{publisher.bankSheba}</span></div>}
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
    </div>
  );
}
