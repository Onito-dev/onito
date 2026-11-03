import { Sparkles, Tag } from 'lucide-react';
import { formatNumberFa, formatToman } from '../lib/utils';

/** Compact offer summary: today's discount and future wallet credit stay distinct. */
export function PurchaseBenefits({ discountToman, cashbackToman, cashbackPercent }: {
  discountToman: number; cashbackToman: number; cashbackPercent: number;
}) {
  if (discountToman <= 0 && cashbackToman <= 0) return null;
  return <div data-store-ui="benefits" aria-label="تخفیف و کش‌بک">
    {discountToman > 0 && <div data-store-benefit="discount"><span><Tag size={16} aria-hidden="true"/>تخفیف این خرید</span><strong>{formatToman(discountToman)}</strong></div>}
    {cashbackToman > 0 && <><div data-store-benefit="cashback"><span><Sparkles size={16} aria-hidden="true"/>کش‌بک {formatNumberFa(cashbackPercent)}٪</span><strong>{formatToman(cashbackToman)}</strong></div><p>پس از تأیید پرداخت، به کیف پول شما اضافه می‌شود و برای خرید بعدی قابل استفاده است.</p></>}
  </div>;
}
