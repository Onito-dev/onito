"use client";

import { useState } from "react";
import type { CreateCustomerAddressBody } from "@onito/shared-types";
import { createCustomerAddressBodySchema, updateCustomerBodySchema } from "@onito/shared-types";
import { useAuth } from "@/context/AuthContext";
import { Field, inputCls, primaryBtn } from "@/components/ui";

type Address = Omit<CreateCustomerAddressBody, "title" | "postalCode"> & { id: string; title?: string | null; postalCode?: string | null };
interface Props {
  customer: { id: string; user?: { fullName?: string | null; displayName?: string | null; phone?: string | null; email?: string | null } | null; internalNotes?: string | null; addresses: Address[] };
  onSaved: () => void | Promise<void>;
}
const blankAddress = { title: "", recipientName: "", phone: "", province: "", city: "", postalCode: "", fullAddress: "", isDefault: false };
const addressFields = [
  ["title", "عنوان آدرس (اختیاری)"], ["recipientName", "نام گیرنده"], ["phone", "تلفن گیرنده"],
  ["province", "استان"], ["city", "شهر"], ["postalCode", "کد پستی"], ["fullAddress", "نشانی کامل"],
] as const;

export default function CustomerEditor({ customer, onSaved }: Props) {
  const { api, me } = useAuth();
  const canEdit = Boolean(me?.roles.some(role => ["admin", "super_admin"].includes(role)) || me?.permissions.includes("customers.update") || me?.permissions.includes("orders.update"));
  const [profile, setProfile] = useState<{ fullName: string; displayName: string; phone: string; email: string; internalNotes: string } | null>(null);
  const [address, setAddress] = useState<typeof blankAddress | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  async function save(kind: "profile" | "address") {
    setFeedback(null);
    const parsed = kind === "profile"
      ? updateCustomerBodySchema.safeParse({ ...profile, phone: profile?.phone || undefined, email: profile?.email.trim() || null })
      : createCustomerAddressBodySchema.safeParse(address);
    if (!parsed.success) {
      setFeedback({ error: true, text: "لطفاً فیلدهای الزامی و قالب شماره موبایل و ایمیل را بررسی کنید." });
      return;
    }
    setSaving(true);
    try {
      if (kind === "profile") await api.customers.update(customer.id, updateCustomerBodySchema.parse(parsed.data));
      else if (addressId) await api.customers.updateAddress(customer.id, addressId, createCustomerAddressBodySchema.parse(parsed.data));
      else await api.customers.createAddress(customer.id, createCustomerAddressBodySchema.parse(parsed.data));
      await onSaved();
      setProfile(null); setAddress(null); setAddressId(null);
      setFeedback({ error: false, text: "اطلاعات با موفقیت ذخیره شد." });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : "ذخیره اطلاعات ناموفق بود." });
    } finally { setSaving(false); }
  }

  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-bold text-slate-900">اطلاعات و آدرس‌های مشتری</h2>
      {canEdit && <div className="flex flex-wrap gap-2">
        <button type="button" disabled={saving} className="min-h-11 rounded-lg border px-3 text-sm disabled:opacity-50" onClick={() => {
          setAddress(null); setFeedback(null);
          setProfile({ fullName: customer.user?.fullName || "", displayName: customer.user?.displayName || "", phone: customer.user?.phone || "", email: customer.user?.email || "", internalNotes: customer.internalNotes || "" });
        }}>ویرایش مشخصات</button>
        <button type="button" disabled={saving} className={`${primaryBtn} min-h-11`} onClick={() => {
          setProfile(null); setFeedback(null); setAddressId(null);
          setAddress({ ...blankAddress, recipientName: customer.user?.fullName || customer.user?.displayName || "", phone: customer.user?.phone || "", isDefault: customer.addresses.length === 0 });
        }}>افزودن آدرس جدید</button>
      </div>}
    </div>
    {feedback && <p role={feedback.error ? "alert" : "status"} className={`text-sm ${feedback.error ? "text-rose-700" : "text-emerald-700"}`}>{feedback.text}</p>}
    {profile && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save("profile"); }}>
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
        {([ ["fullName", "نام و نام خانوادگی"], ["displayName", "نام نمایشی"], ["phone", "شماره موبایل"], ["email", "ایمیل (اختیاری)"], ["internalNotes", "یادداشت داخلی"] ] as const).map(([key, label]) => <Field key={key} label={label}>
          {key === "internalNotes" ? <textarea className={inputCls} rows={3} value={profile[key]} onChange={event => setProfile({ ...profile, [key]: event.target.value })} /> : <input className={inputCls} value={profile[key]} required={key === "fullName" || key === "displayName"} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} maxLength={key === "email" ? 254 : key === "phone" ? 30 : 150} dir={key === "phone" || key === "email" ? "ltr" : undefined} onChange={event => setProfile({ ...profile, [key]: event.target.value })} />}
        </Field>)}
      </fieldset>
      <div className="flex gap-2"><button className={`${primaryBtn} min-h-11`} disabled={saving}>{saving ? "در حال ذخیره…" : "ذخیره مشخصات"}</button><button type="button" className="min-h-11 px-3 text-sm" disabled={saving} onClick={() => setProfile(null)}>انصراف</button></div>
    </form>}
    {address && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save("address"); }}>
      <h3 className="text-sm font-semibold">{addressId ? "ویرایش آدرس" : "آدرس جدید"}</h3>
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
        {addressFields.map(([key, label]) => <Field key={key} label={label}>
          {key === "fullAddress" ? <textarea className={inputCls} required maxLength={1000} rows={3} value={address[key]} onChange={event => setAddress({ ...address, [key]: event.target.value })} /> : <input className={inputCls} required={key !== "title"} maxLength={key === "phone" || key === "postalCode" ? 30 : key === "recipientName" ? 150 : 100} dir={key === "phone" || key === "postalCode" ? "ltr" : undefined} value={address[key]} onChange={event => setAddress({ ...address, [key]: event.target.value })} />}
        </Field>)}
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={address.isDefault} onChange={event => setAddress({ ...address, isDefault: event.target.checked })} />آدرس پیش‌فرض</label>
      </fieldset>
      <div className="flex gap-2"><button className={`${primaryBtn} min-h-11`} disabled={saving}>{saving ? "در حال ذخیره…" : "ذخیره آدرس"}</button><button type="button" className="min-h-11 px-3 text-sm" disabled={saving} onClick={() => setAddress(null)}>انصراف</button></div>
    </form>}
    <div className="space-y-2">
      {customer.addresses.length === 0 && <p className="text-sm text-slate-500">هنوز آدرسی ثبت نشده است.</p>}
      {customer.addresses.map(item => <div key={item.id} className="rounded-lg border border-slate-200 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{item.title ? `${item.title} — ` : ""}{item.recipientName}{item.isDefault ? " (پیش‌فرض)" : ""}</span>
          {canEdit && <button type="button" disabled={saving} className="min-h-11 px-3 text-sky-700 disabled:opacity-50" onClick={() => { setProfile(null); setFeedback(null); setAddressId(item.id); setAddress({ ...blankAddress, ...item, title: item.title || "", postalCode: item.postalCode || "", isDefault: Boolean(item.isDefault) }); }}>ویرایش آدرس</button>}
        </div>
        <p className="leading-7 text-slate-600">{item.province}، {item.city}، {item.fullAddress}</p>
        <p className="text-xs text-slate-500">تلفن: <bdi>{item.phone}</bdi> — کد پستی: <bdi>{item.postalCode || "—"}</bdi></p>
      </div>)}
    </div>
  </section>;
}
