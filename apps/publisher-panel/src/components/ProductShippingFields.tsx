"use client";

import { Plus, Trash2, Truck } from "lucide-react";
import type { ProductShippingMethodBody } from "@onito/shared-types";
import { SHIPPING_CARRIERS, shippingCarrierLabel } from "@onito/shared-types/shipping";
import { Field, inputCls, ghostBtn } from "@/components/ui";

export default function ProductShippingFields({ enabled, methods, onChange }: {
  enabled: boolean;
  methods: ProductShippingMethodBody[];
  onChange: (enabled: boolean, methods: ProductShippingMethodBody[]) => void;
}) {
  const add = () => onChange(true, [...methods, { nameFa: "", carrier: "پست", pricingMode: "fixed", baseCostToman: 0 }]);
  const update = (index: number, patch: Partial<ProductShippingMethodBody>) =>
    onChange(enabled, methods.map((method, i) => i === index ? { ...method, ...patch } : method));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
        <Truck className="h-4 w-4 text-violet-600" /> ارسال این محصول
      </h2>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={enabled} onChange={event => {
          if (event.target.checked && methods.length === 0) add();
          else onChange(event.target.checked, methods);
        }} className="h-4 w-4 accent-violet-600" />
        ارسال جداگانه این محصول
      </label>
      <p className="mt-2 text-xs leading-6 text-slate-500">
        {enabled ? "هزینه ارسال این محصول جدا از ارسال مشترک سفارش و فقط یک‌بار محاسبه می‌شود؛ تعداد و نسخه‌های کالا هزینه را افزایش نمی‌دهند. روش‌ها و هزینه‌های اختصاصی را در زیر تعیین کنید. پس‌کرایه هنگام تحویل پرداخت می‌شود."
          : "این محصول همراه سایر محصولات عادی با یک روش و یک هزینه ارسال مشترک فرستاده می‌شود."}
      </p>
      {enabled && <div className="mt-4 space-y-3">
        {methods.map((method, index) => (
          <fieldset key={index} className="rounded-xl border border-slate-200 p-4">
            <legend className="px-1 text-xs font-bold text-slate-600">روش ارسال {index + 1}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="نام روش ارسال *">
                <input className={inputCls} required maxLength={100} value={method.nameFa}
                  onChange={event => update(index, { nameFa: event.target.value })} placeholder="مثلاً پست پیشتاز" />
              </Field>
              <Field label="شرکت ارسال">
                <input className={inputCls} list="product-shipping-carriers" maxLength={100} value={method.carrier ? shippingCarrierLabel(method.carrier) : ""}
                  onChange={event => update(index, { carrier: event.target.value })} placeholder="پست، تیپاکس یا شرکت دیگر" />
              </Field>
              <Field label="نحوه پرداخت هزینه">
                <select className={inputCls} value={method.pricingMode}
                  onChange={event => update(index, { pricingMode: event.target.value as ProductShippingMethodBody["pricingMode"] })}>
                  <option value="fixed">هزینه ثابت</option>
                  <option value="free">رایگان</option>
                  <option value="recipient_pays">پس‌کرایه (پرداخت هنگام تحویل)</option>
                </select>
              </Field>
              {method.pricingMode === "fixed" && <Field label="هزینه ارسال (تومان) *">
                <input className={inputCls} type="number" dir="ltr" min={0} max={Number.MAX_SAFE_INTEGER} step={1} required
                  value={method.baseCostToman} onChange={event => update(index, { baseCostToman: Number(event.target.value) })} />
              </Field>}
            </div>
            <button type="button" className={`${ghostBtn} mt-3 text-red-600`} onClick={() => onChange(enabled, methods.filter((_, i) => i !== index))}>
              <Trash2 className="h-4 w-4" /> حذف روش ارسال
            </button>
          </fieldset>
        ))}
        {methods.length === 0 && <p role="alert" className="text-xs text-red-600">حداقل یک روش ارسال اضافه کنید.</p>}
        <button type="button" className={ghostBtn} onClick={add} disabled={methods.length >= 20}>
          <Plus className="h-4 w-4" /> افزودن روش ارسال
        </button>
        <datalist id="product-shipping-carriers">
          {SHIPPING_CARRIERS.map(carrier => <option key={carrier.value} value={carrier.label}>{carrier.label}</option>)}
        </datalist>
      </div>}
    </section>
  );
}
