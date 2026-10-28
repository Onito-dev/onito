import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Truck } from 'lucide-react';
import type { Order } from '../types';
import { SHIPMENT_STATUSES, shipmentTrackingUrl, shippingCarrierLabel } from '@onito/shared-types/shipping';

/** Parcel tracking is separate from the order's bank payment references. */
export function OrderShipments({ shipments = [] }: { shipments?: Order['shipments'] }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function copyCode(id: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(id);
      setCopyError(null);
    } catch {
      setCopyError('کپی خودکار انجام نشد؛ کد رهگیری را انتخاب و کپی کنید.');
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-deep)] p-4 sm:p-5 space-y-3" aria-label="رهگیری ارسال سفارش">
      <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--cs-text)]">
        <Truck className="h-4 w-4 text-violet-600 dark:text-violet-400" /> رهگیری ارسال سفارش
      </h2>
      {shipments.length === 0 ? (
        <p className="text-xs text-[var(--cs-text-muted)]">هنوز کد رهگیری ارسال ثبت نشده است؛ پس از ثبت توسط فروشگاه، در این بخش نمایش داده می‌شود.</p>
      ) : shipments.map((shipment, index) => {
        const carrier = shipment.carrier || shipment.method?.carrier;
        const url = shipmentTrackingUrl(carrier, shipment.trackingUrl);
        return (
          <div key={shipment.id} className="rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <strong className="text-[var(--cs-text)]">مرسوله {new Intl.NumberFormat('fa-IR').format(index + 1)} · {carrier ? shippingCarrierLabel(carrier) : shipment.method?.nameFa || 'ارسال سفارش'}</strong>
              <span className="text-[var(--cs-text-secondary)]">{SHIPMENT_STATUSES[shipment.status] || shipment.status}</span>
            </div>
            {shipment.method?.nameFa && <p className="text-[11px] text-[var(--cs-text-muted)]">روش ارسال: {shipment.method.nameFa}</p>}
            {shipment.trackingNumber ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[var(--cs-text-muted)]">کد رهگیری:</span>
                  <code dir="ltr" className="select-all break-all text-sm font-bold text-[var(--cs-text)]">{shipment.trackingNumber}</code>
                  <button type="button" onClick={() => copyCode(shipment.id, shipment.trackingNumber!)} className="inline-flex items-center gap-1 rounded-lg border border-[var(--cs-border-subtle)] px-2 py-1 text-xs text-[var(--cs-text-secondary)]" aria-label="کپی کد رهگیری">
                    {copied === shipment.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied === shipment.id ? 'کپی شد' : 'کپی کد'}
                  </button>
                </div>
                {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white hover:bg-violet-700">
                  رهگیری در سایت شرکت ارسال <ExternalLink className="h-3.5 w-3.5" />
                </a> : <p className="text-xs text-[var(--cs-text-muted)]">برای پیگیری، کد رهگیری را به شرکت ارسال اعلام کنید.</p>}
              </>
            ) : <p className="text-xs text-[var(--cs-text-muted)]">کد رهگیری این مرسوله هنوز ثبت نشده است.</p>}
            {(shipment.shippedAt || shipment.deliveredAt) && <p className="text-[11px] text-[var(--cs-text-muted)]">
              {shipment.shippedAt && `تاریخ ارسال: ${new Date(shipment.shippedAt).toLocaleDateString('fa-IR')}`}
              {shipment.deliveredAt && ` · تاریخ تحویل: ${new Date(shipment.deliveredAt).toLocaleDateString('fa-IR')}`}
            </p>}
          </div>
        );
      })}
      {shipments.some((s) => s.trackingNumber) && <p className="text-[11px] text-[var(--cs-text-muted)]">کد رهگیری را کپی و در سایت شرکت ارسال وارد کنید. آخرین جزئیات جابه‌جایی در سایت همان شرکت قابل مشاهده است.</p>}
      <p role="status" className="text-xs text-[var(--cs-text-muted)]">{copyError || (copied ? 'کد رهگیری کپی شد.' : '')}</p>
    </section>
  );
}
