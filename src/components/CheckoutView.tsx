import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  MapPin,
  Plus,
  ShieldCheck,
  Truck
} from 'lucide-react';
import {
  CartItem,
  InstallmentPlanConfig,
  Order,
  User,
  UserAddress,
  Vendor
} from '../types';
import { formatNumberFa, formatToman } from '../lib/utils';
import { buildCartLines, cartCashback, cartSavedToman, lineDiscountPercent, summarizeCart } from '../lib/pricing';
import {
  planToConfig,
  resolveBackendPlan,
  type PublicPaymentPlan,
} from '../lib/payment-plans';
import { ReceiptImageUploader } from './ReceiptImageUploader';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../lib/wallet';

interface CheckoutViewProps {
  items: CartItem[];
  user: User;
  onBack: () => void;
  discountAmount: number;
  couponCode?: string;
  /** Real installment plans from the backend (see lib/payment-plans.ts). */
  paymentPlans?: PublicPaymentPlan[];
  onOrderSuccess: (order: Order) => void;
}

const cashPlan: InstallmentPlanConfig = {
  id: 'plan_cash_checkout',
  title: 'پرداخت نقدی',
  installmentCount: 1,
  interestRatePercent: 0,
  descriptionFa: 'تسویه کامل هنگام ثبت سفارش',
  badgeText: 'نقدی',
  stages: [{
    stageNumber: 1,
    stageName: 'پرداخت نقدی',
    percentage: 100,
    dueDateDescription: 'هنگام ثبت سفارش',
    isCurrentStage: true
  }]
};

type ShippingMethodOption = {
  id: string;
  nameFa: string;
  carrier?: string;
  pricingMode: 'free' | 'fixed' | 'recipient_pays';
  baseCostToman: number;
};

/** What this method adds to the invoice; free/recipient-pays charge nothing now. */
function shippingMethodFee(method?: ShippingMethodOption): number {
  if (!method || method.pricingMode !== 'fixed') return 0;
  return Math.max(0, Number(method.baseCostToman) || 0);
}

function shippingMethodCostLabel(method: ShippingMethodOption): string {
  if (method.pricingMode === 'free') return 'رایگان';
  if (method.pricingMode === 'recipient_pays') return 'پس‌کرایه';
  return formatToman(shippingMethodFee(method));
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  items,
  user,
  onBack,
  discountAmount,
  couponCode,
  paymentPlans = [],
  onOrderSuccess
}) => {
  // Default address first (the backend orders the list that way too).
  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    () => (user.addresses.find(address => address.isDefault) ?? user.addresses[0])?.id || ''
  );
  // Inline "add a delivery address" form — the profile page used to be the only
  // place to create one, which left a fresh customer with no way to order.
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addressBusy, setAddressBusy] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [addressNotice, setAddressNotice] = useState<string | null>(null);
  const [addressForm, setAddressForm] = useState({
    title: '',
    recipientName: '',
    phone: '',
    province: '',
    city: '',
    postalCode: '',
    fullAddress: ''
  });
  const [depositTime, setDepositTime] = useState('14:30');
  const [receiptImage, setReceiptImage] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [copiedCard, setCopiedCard] = useState(false);
  // Shipping methods come from the backend's public endpoint. The choice is
  // PER GAME (`item.id` → method id): one order can send one title by post and
  // another by express. The fee shown is exactly what the server re-resolves
  // from each line's method when it creates the order.
  const [shippingMethods, setShippingMethods] = useState<ShippingMethodOption[]>([]);
  const [shippingMethodByItem, setShippingMethodByItem] = useState<Record<string, string>>({});
  // The wallet balance comes from the BACKEND (`GET /api/wallet`), never from
  // an invented local number: the server is what debits it at order time.
  const { wallet, refresh: refreshWallet } = useWallet();
  const walletBalance = wallet.balanceToman;
  const [payWithWallet, setPayWithWallet] = useState(false);
  const { tokens, isAuthenticated, addAddress } = useAuth();

  // Addresses arrive asynchronously (login / refresh) and can be removed from
  // another page, so always keep the radio selection pointing at a real row.
  //
  // A just-created address must stay selected: creating it updates the shared
  // user and this component's state in different ticks, so the list can briefly
  // not contain the new id yet — without remembering the intent the effect
  // below would "repair" the selection back to the old default.
  const pendingAddressIdRef = useRef<string | null>(null);
  useEffect(() => {
    const pending = pendingAddressIdRef.current;
    if (pending) {
      if (!user.addresses.some(address => address.id === pending)) return;
      pendingAddressIdRef.current = null;
      if (selectedAddressId !== pending) setSelectedAddressId(pending);
      return;
    }
    if (user.addresses.length === 0) return;
    if (selectedAddressId && user.addresses.some(address => address.id === selectedAddressId)) return;
    const preferred = user.addresses.find(address => address.isDefault) ?? user.addresses[0];
    setSelectedAddressId(preferred.id);
  }, [user.addresses, selectedAddressId]);

  const handleSaveAddress = async () => {
    const required: Array<[keyof typeof addressForm, string]> = [
      ['recipientName', 'نام گیرنده'],
      ['phone', 'شماره تماس گیرنده'],
      ['province', 'استان'],
      ['city', 'شهر'],
      ['postalCode', 'کد پستی'],
      ['fullAddress', 'نشانی کامل'],
    ];
    const missing = required.find(([field]) => !addressForm[field].trim());
    if (missing) {
      setAddressError(`«${missing[1]}» را کامل وارد کنید.`);
      return;
    }
    if (!isAuthenticated || !tokens?.accessToken) {
      setAddressError('برای ثبت آدرس ابتدا وارد حساب خود شوید.');
      return;
    }

    setAddressBusy(true);
    setAddressError(null);
    setAddressNotice(null);
    try {
      const created = await addAddress({
        title: addressForm.title.trim() || 'آدرس تحویل',
        recipientName: addressForm.recipientName.trim(),
        phone: addressForm.phone.trim(),
        province: addressForm.province.trim(),
        city: addressForm.city.trim(),
        postalCode: addressForm.postalCode.trim(),
        fullAddress: addressForm.fullAddress.trim(),
        // The first address becomes the default; the backend keeps only one.
        isDefault: user.addresses.length === 0,
      });
      pendingAddressIdRef.current = created.id;
      setSelectedAddressId(created.id);
      setAddressForm({ title: '', recipientName: '', phone: '', province: '', city: '', postalCode: '', fullAddress: '' });
      setAddressFormOpen(false);
      setAddressNotice('آدرس جدید ذخیره شد و برای این سفارش انتخاب شد.');
    } catch (err) {
      setAddressError(err instanceof Error ? err.message : 'ثبت آدرس ناموفق بود.');
    } finally {
      setAddressBusy(false);
    }
  };

  // A cart line's plan must resolve to a REAL backend plan: the id the orders
  // API validates and the interest/fee it will actually charge. Plans chosen on
  // product/campaign pages carry backend ids now; a cart persisted before that
  // (localStorage) may still hold a display id, which resolves by installment
  // count (see lib/payment-plans.ts).
  const resolvePlan = useCallback(
    (item: CartItem): InstallmentPlanConfig | null => {
      const real = resolveBackendPlan(item.installmentPlan, paymentPlans);
      return real ? planToConfig(real) : null;
    },
    [paymentPlans]
  );

  // Lines that asked for installments but have no matching backend plan: the
  // order is blocked instead of being created at a different price.
  const unresolvedInstallmentLines = useMemo(
    () => items.filter(item => (item.installmentPlan?.installmentCount ?? 1) > 1 && !resolvePlan(item)),
    [items, resolvePlan]
  );

  useEffect(() => {
    fetch('/api/shipping/methods/public')
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          setShippingMethods(res.data);
        }
      })
      .catch(() => {
        // No methods → checkout stays blocked until every game has one.
      });
  }, []);

  // Seed/repair one choice per cart line. Existing customer choices are kept;
  // removed lines are dropped and a deactivated method falls back to the first
  // active one. The guard returns the SAME object when nothing changed, so this
  // effect cannot loop.
  useEffect(() => {
    if (shippingMethods.length === 0) return;
    const activeIds = new Set(shippingMethods.map((method) => method.id));
    setShippingMethodByItem((previous) => {
      const next: Record<string, string> = {};
      let changed = false;
      for (const item of items) {
        const current = previous[item.id];
        if (current && activeIds.has(current)) {
          next[item.id] = current;
        } else {
          next[item.id] = shippingMethods[0].id;
          changed = true;
        }
      }
      if (Object.keys(previous).length !== Object.keys(next).length) changed = true;
      return changed ? next : previous;
    });
  }, [items, shippingMethods]);

  // Every line is priced with the backend formula (unitPrice × quantity +
  // add-ons, charged once per line) and its resolved plan, so the numbers shown
  // ARE the numbers the API will charge. The backend-computed coupon and the
  // shipping fee reduce what is transferred today; the coupon also reduces the
  // total commitment (the API spreads it over the earliest installments).
  const lines = useMemo(() => buildCartLines(items, resolvePlan), [items, resolvePlan]);

  // Cash lines get a plan-less config so every line renders uniformly below.
  const itemLines = useMemo(
    () => lines.map(line => ({ ...line, plan: line.plan ?? cashPlan })),
    [lines]
  );

  // Each line's own method and fee. The server receives one method id per item
  // and sums the same fees, so the invoice cannot drift from this card.
  const shippingByLine = useMemo(
    () =>
      itemLines.map((line) => {
        const method = shippingMethods.find(
          (candidate) => candidate.id === shippingMethodByItem[line.item.id],
        );
        return { line, method, feeToman: shippingMethodFee(method) };
      }),
    [itemLines, shippingMethodByItem, shippingMethods],
  );
  const shippingFee = shippingByLine.reduce((sum, line) => sum + line.feeToman, 0);
  const allShippingSelected =
    itemLines.length > 0 && shippingByLine.every((line) => Boolean(line.method));

  const totals = summarizeCart(lines, discountAmount, shippingFee);
  // What the wallet receives as these payments are approved — the exact per-line
  // rates the API snapshots when it creates the order.
  const checkoutCashback = cartCashback(lines, discountAmount);
  // The PRODUCT discounts inside the prices above — informational, never a
  // second subtraction (the units are already net of them).
  const checkoutSavedToman = cartSavedToman(lines);
  const itemsTotal = totals.itemsTotalToman;
  const hasInstallmentItems = totals.hasInstallments;
  const installmentCommitment = totals.commitmentToman;
  const totalInterest = totals.financingToman;

  // The wallet has exactly two jobs, and the server enforces both:
  //  · a NON-installment order can be settled IN FULL from it, and
  //  · an installment order can have its FIRST installment («پیش‌پرداخت») paid
  //    from it — never a later one, which stays card-to-card.
  // Partial wallet credit anywhere else is not offered: it would show a smaller
  // "pay today" number while the server charged (and financed) the full price.
  //
  // `payableTodayToman` is the coupon-correct figure: the first (reduced)
  // installment of every plan line + the amount owed outside the schedule
  // (cash lines + shipping). `advanceToman` is its installment half — exactly
  // what the server debits when we ask it to settle the advance.
  const cardPayable = totals.payableTodayToman;
  const advanceToman = totals.advanceToman;
  const walletCoversAll =
    !hasInstallmentItems && walletBalance > 0 && walletBalance >= cardPayable;
  const walletCoversAdvance =
    hasInstallmentItems && advanceToman > 0 && walletBalance >= advanceToman;
  const walletApplied = payWithWallet
    ? walletCoversAll
      ? cardPayable
      : walletCoversAdvance
        ? advanceToman
        : 0
    : 0;
  // The wallet is paying the advance, not the whole order: the rest of the
  // first installment… and every later one is still card-to-card with a receipt.
  const walletPaysAdvance = walletApplied > 0 && !walletCoversAll;
  const finalPayable = Math.max(0, cardPayable - walletApplied);
  // The wallet covers everything due TODAY (a cash order in full, or the first
  // installment of an installment order). Nothing is transferred card-to-card
  // now, so the receipt prompts must not pretend otherwise — only the LATER
  // installments stay card-to-card, and they are not part of this payment.
  const nothingDueToday = cardPayable > 0 && finalPayable === 0;
  // The button names what pressing it actually does.
  const submitLabel = nothingDueToday
    ? walletPaysAdvance
      ? 'ثبت سفارش و پرداخت قسط اول از کیف پول'
      : 'ثبت سفارش و پرداخت کامل از کیف پول'
    : hasInstallmentItems
      ? 'ثبت سفارش و ارسال رسید قسط اول'
      : 'ثبت سفارش و ارسال رسید';
  // The address is optional only until the order is submitted: a FAKE id used
  // to be sent here (`checkout-address`), which the orders API rejects as an
  // invalid uuid — so a customer with no saved address could not order at all.
  // Now the address is undefined until one exists, and the submit guards it.
  const currentAddress: UserAddress | undefined =
    user.addresses.find(address => address.id === selectedAddressId) || user.addresses[0];
  // The customer pays the PUBLISHER's own card (there is no platform settlement
  // and no wallet module). The card therefore has to come from the publisher
  // record, never from a placeholder: an invented card number here would send a
  // real transfer to nowhere.
  const primaryVendorId = items[0]?.vendorId || '';
  const vendorName = items[0]?.vendorName || 'ناشر';
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [vendorLookupDone, setVendorLookupDone] = useState(false);

  useEffect(() => {
    if (!primaryVendorId) {
      setVendorLookupDone(true);
      return;
    }
    let cancelled = false;
    fetch('/api/vendors')
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        const list: Vendor[] = res?.success && Array.isArray(res.data) ? res.data : [];
        setVendor(
          list.find((v) => v.id === primaryVendorId || v.slug === primaryVendorId) ?? null,
        );
      })
      .catch(() => {
        if (!cancelled) setVendor(null);
      })
      .finally(() => {
        if (!cancelled) setVendorLookupDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [primaryVendorId]);

  const payee = vendor?.bankCardInfo;
  const hasPayeeCard = Boolean(payee?.cardNumber);
  const payeeCardNumber = payee?.cardNumber || '';

  const handleCopyCard = () => {
    if (!payeeCardNumber) return;
    navigator.clipboard?.writeText(payeeCardNumber.replace(/-/g, ''));
    setCopiedCard(true);
    setTimeout(() => setCopiedCard(false), 2000);
  };

  const handleSubmitOrder = async (event: React.FormEvent) => {
    event.preventDefault();

    // Real orders live in the backend — a guest cannot place one.
    if (!isAuthenticated) {
      setAuthRequired(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setAuthRequired(false);

    if (!allShippingSelected) {
      alert('برای هر بازی روش ارسال را انتخاب کنید.');
      return;
    }

    // No address yet → the order API has nothing to ship to (and rejects a fake
    // id). Open the inline form right here instead of failing at the API.
    if (!currentAddress) {
      setSubmitError('برای ثبت سفارش، اول آدرس تحویل را وارد کنید.');
      setAddressFormOpen(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // An installment line without a matching backend plan would be created at a
    // different price than the one on screen — refuse it instead.
    if (unresolvedInstallmentLines.length > 0) {
      setSubmitError('طرح اقساطی این سبد در حال حاضر در دسترس نیست. لطفاً پرداخت نقدی را انتخاب کنید یا سبد را به‌روز کنید.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Nothing to transfer into means the publisher could never confirm this
    // order — block it instead of creating an unpayable one.
    if (finalPayable > 0 && !hasPayeeCard) {
      setSubmitError(
        'اطلاعات کارت ناشر در دسترس نیست، بنابراین امکان انتقال وجه وجود ندارد. لطفاً بعداً تلاش کنید یا با پشتیبانی تماس بگیرید.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (walletApplied < cardPayable && !receiptImage) {
      alert('برای مبلغ باقی‌مانده، آپلود تصویر رسید کارت‌به‌کارت الزامی است.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    const now = new Date();
    const authHeaders = {
      'Content-Type': 'application/json',
      ...(tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
    };

    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          // Prices, titles and the coupon discount are resolved server-side;
          // only the buyer's choices travel: product, tier, plan and add-ons.
          items: itemLines.map(line => ({
            productId: line.item.gameId,
            quantity: line.item.quantity,
            campaignId: line.item.campaignId,
            campaignTierId: line.item.tierId,
            // The REAL backend plan id (cash lines send none).
            installmentPlanId: line.plan.installmentCount > 1 ? line.plan.id : undefined,
            // The method chosen FOR THIS GAME; the server prices every line
            // from its own method and sums the fees.
            shippingMethodId: shippingMethodByItem[line.item.id],
            addons: line.item.selectedAddons?.map(addon => ({ addonId: addon.addonId, quantity: 1 })),
          })),
          couponCode,
          // `'wallet'` means the wallet settles this order IN FULL, which the
          // backend only allows on a non-installment cart. On an installment
          // cart the applied amount happens to equal today's payable (it IS the
          // advance), so comparing those two numbers sent `'wallet'` and the
          // order was refused with "full wallet payment is not available for
          // installment orders". The flag below is the honest test.
          paymentMethod: walletCoversAll && walletApplied > 0 ? 'wallet' : 'card_to_card',
          // The wallet pays the advance of an installment order; the server
          // settles exactly the first installment of each plan line (never a
          // later one) and computes the amount itself.
          walletFirstInstallment: walletPaysAdvance || undefined,
          // The address owns who receives the parcel — the buyer may ship to
          // someone else — so the recipient comes from the address, not the
          // signed-in account.
          recipientName: currentAddress.recipientName || user.displayName,
          recipientPhone: currentAddress.phone || user.phone,
          addressId: currentAddress.id,
          customerNotes: orderNotes,
          depositTime,
          receiptImageUrl: receiptImage,
        }),
      });

      const result = await response.json().catch(() => null) as
        | { success?: boolean; data?: unknown; message?: string }
        | null;

      if (!response.ok || !result?.success || !result?.data) {
        // The server refused the order (invalid plan/add-on, coupon, stock…).
        // There is deliberately NO local fallback here: creating a client-side
        // order used to show a "registered" order that the backend never had,
        // with a receipt nobody could match to it.
        setSubmitError(result?.message || `ثبت سفارش ناموفق بود (کد ${response.status}).`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const created = result.data as Order;

      // Attach the receipt the buyer uploaded here — it used to be dropped for
      // cash orders and never reached the installment rows either.
      if (receiptImage && tokens?.accessToken && finalPayable > 0) {
        // What the order itself owes OUTSIDE the installment schedule: the cash
        // lines + shipping, minus only the coupon share the schedule did NOT
        // absorb (see lib/pricing.ts). Each plan line's advance is recorded by
        // the installments module from its own receipt. Subtracting the WHOLE
        // coupon here as well used to make the order-level receipt too small,
        // so the recorded payments added up below the order total.
        const externalDue = totals.externalDueToman;

        // Order-level first: it accepts a receipt while the order is still
        // awaiting payment (or after a rejected one).
        if (externalDue > 0 && created.id && created.paymentStatus !== 'receipt_uploaded' && !created.cardToCardDetails?.receiptImageUrl) {
          await fetch(`/api/orders/${created.id}/upload-receipt`, {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              receiptImageUrl: receiptImage,
              amountToman: externalDue,
              depositTime,
              depositDate: now.toLocaleDateString('fa-IR'),
            }),
          }).catch(() => undefined);
        }

        // A first installment fully covered by the coupon is already settled
        // server-side — uploading a receipt for 0 toman would open a pointless
        // review and could never be approved into "paid".
        // An advance the wallet already settled needs no receipt: the server
        // marked those installments paid when it created the order, and paying
        // them again here would open a review nobody could approve.
        const schedule = created.installmentSchedule ?? (created as any).installments ?? [];
        const firstInstallments = schedule
          .filter((inst: any) => inst.installmentNumber === 1 && inst.id && (inst.amountToman ?? 0) > 0 && inst.status !== 'under_review' && !inst.receiptImageUrl);
        if (hasInstallmentItems && !walletPaysAdvance && firstInstallments.length > 0) {
          // One installment per plan line: the first one of each line.
          await Promise.all(
            firstInstallments.map((inst: any) =>
              fetch(`/api/installments/${inst.id}/pay`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({ receiptImageUrl: receiptImage }),
              }).catch(() => undefined),
            ),
          );
        }
      }

      // A wallet-settled order just debited the balance server-side.
      if (walletApplied > 0) void refreshWallet();

      const patchedOrder: Order = {
        ...created,
        paymentStatus: receiptImage ? 'receipt_uploaded' : created.paymentStatus,
        cardToCardDetails: receiptImage
          ? {
              vendorId: created.cardToCardDetails?.vendorId || '',
              vendorName: created.cardToCardDetails?.vendorName || '',
              bankName: created.cardToCardDetails?.bankName || '',
              cardNumber: created.cardToCardDetails?.cardNumber || '',
              shebaNumber: created.cardToCardDetails?.shebaNumber || '',
              accountHolder: created.cardToCardDetails?.accountHolder || '',
              receiptImageUrl: receiptImage,
              depositTime,
              depositDate: now.toLocaleDateString('fa-IR'),
            }
          : created.cardToCardDetails,
        installmentSchedule: created.installmentSchedule?.map((inst) =>
          inst.installmentNumber === 1 && receiptImage && !walletPaysAdvance
            ? { ...inst, status: 'under_review', receiptImageUrl: receiptImage }
            : inst,
        ),
      };

      onOrderSuccess(patchedOrder);
    } catch (error) {
      console.warn('Order API unavailable.', error);
      setSubmitError('ارتباط با سرور برقرار نشد. لطفاً چند لحظه بعد دوباره تلاش کنید.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full min-w-0 max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-6 animate-in fade-in">
      <button
        id="checkout-back-btn"
        onClick={onBack}
        className="inline-flex items-center gap-1 text-xs font-bold text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-400 transition-colors bg-[var(--cs-surface-deep)] px-3 py-1.5 rounded-xl border border-[var(--cs-border-subtle)]"
      >
        <ChevronRight className="w-4 h-4" />
        <span>بازگشت به سبد خرید</span>
      </button>

      <div>
        <h1 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">تسویه حساب و نهایی‌سازی سفارش</h1>
        <p className="text-xs text-[var(--cs-text-muted)] mt-1">
          طرح پرداخت هر محصول در صفحهٔ خودش انتخاب شده و اینجا فقط نمایش داده می‌شود.
        </p>
      </div>

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="min-w-0 bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-[var(--cs-border-subtle)] space-y-3">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--cs-text)] flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>آدرس گیرنده سفارش</span>
              </span>
              <button
                type="button"
                id="checkout-add-address-btn"
                onClick={() => {
                  setAddressFormOpen(open => !open);
                  setAddressError(null);
                  setAddressNotice(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-[11px] font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addressFormOpen ? 'بستن فرم' : 'افزودن آدرس جدید'}</span>
              </button>
            </h3>

            {user.addresses.length === 0 && !addressFormOpen && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                هنوز آدرسی ثبت نکرده‌اید. برای ثبت سفارش، با دکمهٔ «افزودن آدرس جدید» آدرس تحویل را وارد کنید.
              </p>
            )}

            {addressNotice && (
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-[11px] text-emerald-700 dark:text-emerald-300">
                {addressNotice}
              </p>
            )}

            {addressFormOpen && (
              <div className="rounded-2xl border border-violet-500/30 bg-[var(--cs-surface-raised)] p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--cs-text-muted)] block">عنوان آدرس (اختیاری)</span>
                    <input
                      value={addressForm.title}
                      onChange={event => setAddressForm({ ...addressForm, title: event.target.value })}
                      placeholder="خانه / محل کار"
                      className="w-full bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--cs-text-muted)] block">نام گیرنده *</span>
                    <input
                      value={addressForm.recipientName}
                      onChange={event => setAddressForm({ ...addressForm, recipientName: event.target.value })}
                      placeholder="نام و نام خانوادگی"
                      className="w-full bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--cs-text-muted)] block">شماره تماس گیرنده *</span>
                    <input
                      dir="ltr"
                      value={addressForm.phone}
                      onChange={event => setAddressForm({ ...addressForm, phone: event.target.value })}
                      placeholder="09xxxxxxxxx"
                      className="w-full bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--cs-text-muted)] block">کد پستی *</span>
                    <input
                      dir="ltr"
                      value={addressForm.postalCode}
                      onChange={event => setAddressForm({ ...addressForm, postalCode: event.target.value })}
                      placeholder="1234567890"
                      className="w-full bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--cs-text-muted)] block">استان *</span>
                    <input
                      value={addressForm.province}
                      onChange={event => setAddressForm({ ...addressForm, province: event.target.value })}
                      placeholder="تهران"
                      className="w-full bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[var(--cs-text-muted)] block">شهر *</span>
                    <input
                      value={addressForm.city}
                      onChange={event => setAddressForm({ ...addressForm, city: event.target.value })}
                      placeholder="تهران"
                      className="w-full bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
                    />
                  </label>
                </div>
                <label className="space-y-1 block">
                  <span className="text-[10px] text-[var(--cs-text-muted)] block">نشانی کامل پستی *</span>
                  <textarea
                    value={addressForm.fullAddress}
                    onChange={event => setAddressForm({ ...addressForm, fullAddress: event.target.value })}
                    rows={3}
                    placeholder="خیابان، کوچه، پلاک، واحد"
                    className="w-full bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
                  />
                </label>

                {addressError && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-700 dark:text-rose-300">
                    {addressError}
                  </p>
                )}

                <button
                  type="button"
                  id="checkout-save-address-btn"
                  onClick={handleSaveAddress}
                  disabled={addressBusy}
                  className="w-full rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-violet-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {addressBusy ? 'در حال ذخیره آدرس...' : 'ذخیره و انتخاب این آدرس'}
                </button>
              </div>
            )}

            <div className="space-y-2">
              {user.addresses.map(address => (
                <label
                  key={address.id}
                  className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                    selectedAddressId === address.id
                      ? 'bg-violet-500/10 border-purple-500/50 text-[var(--cs-text)]'
                      : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)] hover:border-violet-500/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryAddress"
                    value={address.id}
                    checked={selectedAddressId === address.id}
                    onChange={() => setSelectedAddressId(address.id)}
                    className="mt-0.5 text-violet-600 dark:text-violet-400 focus:ring-violet-500"
                  />
                  <div className="text-xs space-y-0.5 min-w-0">
                    <strong className="text-[var(--cs-text)] block font-bold flex items-center gap-1.5">
                      <span>{address.title || address.recipientName || 'آدرس تحویل'}</span>
                      {address.isDefault && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">پیش‌فرض</span>
                      )}
                    </strong>
                    <p className="text-[var(--cs-text-secondary)] break-words">{address.fullAddress}</p>
                    <span className="text-[11px] text-[var(--cs-text-muted)] block font-mono break-words">
                      کد پستی: {address.postalCode} • گیرنده: {address.receiverName || address.recipientName || '-'} ({address.receiverPhone || address.phone || '-'})
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="min-w-0 bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-[var(--cs-border-subtle)] space-y-4">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>شرایط پرداخت انتخاب‌شده</span>
            </h3>
            {/* Wallet credit: the WHOLE order (cash carts), or the first
                installment (قسط اول / پیش‌پرداخت) of an installment order. */}
            {walletCoversAll && (
              <label className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={payWithWallet} onChange={(e) => setPayWithWallet(e.target.checked)} />
                <span>پرداخت کامل سفارش از کیف پول ({formatToman(walletBalance)})</span>
              </label>
            )}
            {walletCoversAdvance && (
              <label className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-3 cursor-pointer">
                <input className="mt-0.5" type="checkbox" checked={payWithWallet} onChange={(e) => setPayWithWallet(e.target.checked)} />
                <span>
                  <strong className="block font-black">پرداخت قسط اول ({formatToman(advanceToman)}) از کیف پول</strong>
                  <span className="block text-[10px] mt-0.5 leading-relaxed">
                    موجودی شما {formatToman(walletBalance)} است. فقط قسط اول از کیف پول پرداخت می‌شود؛ بقیهٔ اقساط کارت‌به‌کارت است.
                  </span>
                </span>
              </label>
            )}
            {walletBalance > 0 && !walletCoversAll && !walletCoversAdvance && (
              <p className="text-[10px] text-[var(--cs-text-muted)]">
                {hasInstallmentItems
                  ? `موجودی کیف پول (${formatToman(walletBalance)}) برای قسط اول (${formatToman(advanceToman)}) کافی نیست؛ با کارت‌به‌کارت پرداخت کنید.`
                  : `موجودی کیف پول (${formatToman(walletBalance)}) برای تسویهٔ کامل این سفارش کافی نیست.`}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {itemLines.map(line => (
                <div key={line.item.id} className="bg-[var(--cs-surface-raised)] p-3.5 rounded-xl border border-[var(--cs-border-subtle)] space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs text-[var(--cs-text)] truncate">{line.item.gameTitleFa}</strong>
                    <span className="text-[10px] text-violet-600 dark:text-violet-400 font-bold shrink-0">{line.plan.title}</span>
                  </div>
                  <p className="text-[10px] text-[var(--cs-text-muted)]">{line.plan.descriptionFa}</p>
                  {line.plan.installmentCount > 1 ? (
                    <div className="space-y-1 border-t border-[var(--cs-border-subtle)] pt-2">
                      {line.breakdown.stages.map(stage => (
                        <div key={stage.stageNumber} className="flex items-center justify-between gap-2 text-[10px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[var(--cs-text-secondary)] font-medium shrink-0">{stage.stageName}</span>
                            {stage.dueDateDescription && (
                              <span className="text-[9px] text-[var(--cs-text-muted)] bg-[var(--cs-surface)] px-1.5 py-0.5 rounded border border-[var(--cs-border-subtle)] truncate">
                                {stage.dueDateDescription}
                              </span>
                            )}
                          </div>
                          <span className="text-violet-600 dark:text-violet-400 font-mono shrink-0">{formatToman(stage.amountToman)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 border-t border-[var(--cs-border-subtle)] pt-2">تسویه کامل در همین سفارش</div>
                  )}
                </div>
              ))}
            </div>

            {hasInstallmentItems && (
              <div className="bg-purple-500/5 border border-violet-500/20 rounded-xl p-3 text-xs text-violet-700 dark:text-violet-200 flex items-start gap-2">
                <Calendar className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>
                  {walletPaysAdvance
                    ? 'قسط اول هنگام ثبت از کیف پول پرداخت می‌شود؛ بقیهٔ اقساط را در سررسید کارت‌به‌کارت واریز کنید.'
                    : 'برای قسط اول، یک رسید کارت‌به‌کارت ارسال می‌شود؛ تا تأیید مالی هیچ قسطی پرداخت‌شده نیست.'}
                </span>
              </div>
            )}
          </div>

          {/* Shipping method PER GAME — each line sends its own method id and
              the server charges exactly the fee shown for that line. */}
          <div className="bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-[var(--cs-border-subtle)] space-y-3">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
              <Truck className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>روش ارسال هر بازی</span>
            </h3>
            <p className="text-[10px] text-[var(--cs-text-muted)] leading-relaxed">
              برای هر بازی می‌توانید روش ارسال جداگانه انتخاب کنید. هزینهٔ هر مرسوله بر اساس روش انتخابی همان بازی محاسبه می‌شود.
            </p>
            {shippingMethods.length === 0 ? (
              <p className="text-[11px] text-[var(--cs-text-muted)]">در حال دریافت روش‌های ارسال...</p>
            ) : (
              <div className="space-y-3">
                {shippingByLine.map(({ line, method: chosenMethod }) => (
                  <div
                    key={line.item.id}
                    className="bg-[var(--cs-surface-raised)] p-3.5 rounded-2xl border border-[var(--cs-border-subtle)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="text-xs text-[var(--cs-text)] block truncate">
                          {line.item.gameTitleFa}
                        </strong>
                        <span className="text-[10px] text-[var(--cs-text-muted)] block">
                          {formatNumberFa(line.item.quantity)} عدد
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold shrink-0 ${
                          chosenMethod
                            ? 'text-violet-600 dark:text-violet-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {chosenMethod ? shippingMethodCostLabel(chosenMethod) : 'انتخاب نشده'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {shippingMethods.map((method) => {
                        const selected = chosenMethod?.id === method.id;
                        return (
                          <label
                            key={method.id}
                            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                              selected
                                ? 'bg-[var(--cs-surface-high)] border-purple-500/50 text-[var(--cs-text)]'
                                : 'bg-[var(--cs-surface)] border-[var(--cs-border-subtle)] text-[var(--cs-text-secondary)] hover:border-violet-500/40'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="radio"
                                name={`shippingMethod-${line.item.id}`}
                                value={method.id}
                                checked={selected}
                                onChange={() =>
                                  setShippingMethodByItem((previous) => ({
                                    ...previous,
                                    [line.item.id]: method.id,
                                  }))
                                }
                                className="text-violet-600 dark:text-violet-400 focus:ring-violet-500 shrink-0"
                              />
                              <div className="text-[11px] min-w-0">
                                <strong className="text-[var(--cs-text)] block font-bold truncate">
                                  {method.nameFa}
                                </strong>
                                {method.carrier && (
                                  <span className="text-[9px] text-[var(--cs-text-muted)] block truncate">
                                    {method.carrier}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="text-[10px] font-bold text-violet-600 dark:text-violet-400 shrink-0">
                              {shippingMethodCostLabel(method)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card-to-card with receipt — the only payment method (the backend
              has no wallet module, so a wallet option would be fake). */}
          <div className="bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-[var(--cs-border-subtle)] space-y-4">
            <div className="flex items-center gap-2 text-xs text-violet-600 dark:text-violet-400 font-bold">
              <Building2 className="w-4 h-4" />
              <span>
                {/* Order matters: on an installment cart the wallet-applied sum
                    EQUALS today's payable (it IS the advance), so testing
                    "covers everything" first would claim the whole order was
                    paid from the wallet. Only a cash cart settles in full. */}
                {walletApplied <= 0
                  ? `پرداخت کارت‌به‌کارت و ارسال رسید${hasInstallmentItems ? ' قسط اول' : ''}`
                  : walletPaysAdvance
                    ? `قسط اول از کیف پول${finalPayable > 0 ? ` + رسید کارت‌به‌کارت برای ${formatToman(finalPayable)}` : ''}`
                    : 'پرداخت کامل از کیف پول'}
              </span>
            </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-[var(--cs-border-subtle)]">
                  <span className="text-[10px] text-[var(--cs-text-muted)] block">بانک و نام صاحب حساب:</span>
                  <strong className="text-[var(--cs-text)] text-xs">
                    {hasPayeeCard
                      ? `${payee?.bankName || '—'} - ${payee?.accountHolderName || vendorName}`
                      : 'در دسترس نیست'}
                  </strong>
                </div>
                <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-[var(--cs-border-subtle)] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] text-[var(--cs-text-muted)] block">شماره کارت مقصد:</span>
                    {hasPayeeCard ? (
                      <strong className="text-violet-600 dark:text-violet-400 font-mono text-xs font-bold block break-all">{payeeCardNumber}</strong>
                    ) : (
                      <strong className="text-xs font-bold text-amber-600 dark:text-amber-400 block">
                        {vendorLookupDone
                          ? `کارت ناشر «${vendorName}» ثبت نشده است — لطفاً با پشتیبانی تماس بگیرید.`
                          : 'در حال دریافت کارت ناشر…'}
                      </strong>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCard}
                    disabled={!hasPayeeCard}
                    className="p-1.5 bg-violet-500/10 hover:bg-violet-500/20 text-[var(--cs-text-secondary)] rounded text-xs shrink-0 disabled:cursor-not-allowed disabled:opacity-40"
                    title="کپی شماره کارت"
                  >
                    {copiedCard ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {nothingDueToday ? (
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold leading-relaxed pt-2 border-t border-[var(--cs-border-subtle)]">
                  {walletPaysAdvance
                    ? 'قسط اول امروز از کیف پول پرداخت می‌شود؛ قسط‌های بعدی را کارت‌به‌کارت به همین کارت واریز کنید.'
                    : 'کل مبلغ امروز از کیف پول پرداخت می‌شود؛ واریز کارت‌به‌کارت لازم نیست.'}
                </p>
              ) : (
              <div className="space-y-3 pt-2 border-t border-[var(--cs-border-subtle)]">
                <div>
                  <label className="text-[10px] text-[var(--cs-text-muted)] block mb-1">ساعت واریز:</label>
                  <input
                    type="text"
                    value={depositTime}
                    onChange={event => setDepositTime(event.target.value)}
                    placeholder="14:30"
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--cs-text)] text-center outline-none focus:border-violet-500"
                  />
                </div>

                <ReceiptImageUploader
                  receiptImage={receiptImage}
                  onImageChange={image => setReceiptImage(image || '')}
                  label="تصویر رسید واریز (الزامی)"
                />
              </div>
              )}
            </div>

          <div className="bg-[var(--cs-surface-deep)] p-4 rounded-2xl border border-[var(--cs-border-subtle)] space-y-1.5">
            <label className="text-xs font-bold text-[var(--cs-text-secondary)] block">یادداشت برای بسته‌بندی (اختیاری):</label>
            <textarea
              value={orderNotes}
              onChange={event => setOrderNotes(event.target.value)}
              rows={2}
              placeholder="مثلا: بسته‌بندی ویژه کادویی، درج نام خاص..."
              className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-xl p-2.5 text-xs text-[var(--cs-text)] outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="min-w-0 bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-[var(--cs-border-subtle)] space-y-4 lg:sticky lg:top-20">
            <h3 className="text-sm font-bold text-[var(--cs-text)] pb-2.5 border-b border-[var(--cs-border-subtle)]">
              خلاصه فاکتور سفارش ({formatNumberFa(items.length)} قلم)
            </h3>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
              {itemLines.map(line => (
                <div key={line.item.id} className="flex items-center justify-between gap-2 py-1 border-b border-[var(--cs-border-subtle)]">
                  <div className="flex items-center gap-2 overflow-hidden min-w-0">
                    <span className="w-5 h-5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-400 font-bold flex items-center justify-center text-[10px] shrink-0">{formatNumberFa(line.item.quantity)}×</span>
                    <div className="min-w-0">
                      <span className="text-[var(--cs-text-secondary)] truncate block">{line.item.gameTitleFa}</span>
                      <span className="text-[10px] text-violet-600 dark:text-violet-400 truncate block">{line.plan.title}</span>
                      {lineDiscountPercent(line.item) > 0 && (
                        <span className="text-[10px] text-emerald-700 dark:text-emerald-300 truncate block">
                          ٪{formatNumberFa(lineDiscountPercent(line.item))} تخفیف محصول
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-violet-600 dark:text-violet-400 font-bold shrink-0">{formatToman(line.breakdown.baseAmountToman)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-xs text-[var(--cs-text-muted)] pt-2 border-t border-[var(--cs-border-subtle)]">
              <div className="flex justify-between gap-3">
                <span>جمع بازی‌ها و افزودنی‌ها:</span>
                <span className="text-[var(--cs-text-secondary)] font-bold shrink-0">{formatToman(itemsTotal)}</span>
              </div>
              {walletApplied > 0 && (
                <div className="flex justify-between gap-3 text-emerald-600 dark:text-emerald-400 font-bold">
                  <span>{walletPaysAdvance ? 'قسط اول از اعتبار کیف پول:' : 'اعتبار کیف پول:'}</span>
                  <span className="shrink-0">- {formatToman(walletApplied)}</span>
                </div>
              )}
              {discountAmount > 0 && (
                <div className="flex justify-between gap-3 text-emerald-600 dark:text-emerald-400 font-bold">
                  <span>تخفیف کوپن ({couponCode}):</span>
                  <span className="shrink-0">- {formatToman(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <span>
                  هزینه ارسال{shippingByLine.length > 1 ? ` (${formatNumberFa(shippingByLine.length)} مرسوله)` : ''}:
                </span>
                <span className="shrink-0">
                  {shippingFee > 0 ? (
                    formatToman(shippingFee)
                  ) : shippingByLine.some((line) => line.method?.pricingMode === 'recipient_pays') ? (
                    <strong className="text-amber-600 dark:text-amber-400">پس‌کرایه</strong>
                  ) : (
                    <strong className="text-emerald-600 dark:text-emerald-400">رایگان</strong>
                  )}
                </span>
              </div>
              {hasInstallmentItems && totalInterest > 0 && (
                <div className="flex justify-between gap-3 text-violet-600 dark:text-violet-400">
                  <span>هزینهٔ پرداخت اقساطی:</span>
                  <span className="shrink-0">+ {formatToman(totalInterest)}</span>
                </div>
              )}
              {checkoutSavedToman > 0 && (
                <div className="flex justify-between gap-3 text-emerald-700 dark:text-emerald-300 font-bold">
                  <span>سود شما از تخفیف محصولات:</span>
                  <span className="shrink-0">{formatToman(checkoutSavedToman)}</span>
                </div>
              )}
              {checkoutCashback.totalToman > 0 && (
                <div className="flex justify-between gap-3 text-emerald-600 dark:text-emerald-400 font-bold">
                  <span>🎁 کشبک این سفارش:</span>
                  <span className="shrink-0">+ {formatToman(checkoutCashback.totalToman)}</span>
                </div>
              )}
              <div className="flex justify-between gap-3 text-sm sm:text-base font-black text-[var(--cs-text)] pt-2.5 border-t border-[var(--cs-border-subtle)]">
                <span>مبلغ قابل پرداخت امروز:</span>
                <span className="text-violet-600 dark:text-violet-400 font-mono text-base sm:text-lg shrink-0">{formatToman(finalPayable)}</span>
              </div>
              {hasInstallmentItems && (
                <div className="bg-violet-500/10 p-2.5 rounded-xl border border-violet-500/20 text-xs text-violet-600 dark:text-violet-300 flex justify-between gap-2 items-center mt-2">
                  <span>مجموع تعهد اقساط:</span>
                  <strong className="text-xs sm:text-sm font-black shrink-0">{formatToman(installmentCommitment)}</strong>
                </div>
              )}
              {checkoutCashback.totalToman > 0 && (
                <div className="bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/25 text-[11px] leading-relaxed text-emerald-700 dark:text-emerald-300 mt-2">
                  <strong className="block font-black">
                    🎁 {formatToman(checkoutCashback.totalToman)} کشبک به کیف پول شما برمی‌گردد
                  </strong>
                  <span>
                    به‌ازای هر پرداخت تأییدشده واریز می‌شود؛ هزینهٔ ارسال و کارمزد اقساط در کشبک حساب نمی‌شوند.
                  </span>
                </div>
              )}
            </div>

            {authRequired && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3.5 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  برای ثبت سفارش ابتدا وارد حساب خود شوید.
                </p>
                <p className="text-rose-700/90 dark:text-rose-300/80 leading-relaxed">
                  با ورود یا ثبت‌نام (کد تأیید پیامکی) ادامه دهید.
                </p>
                <a
                  href="/profile"
                  className="inline-block bg-rose-500 hover:bg-rose-400 text-[color:var(--cs-white)] font-black px-4 py-2 rounded-xl text-xs transition-colors"
                >
                  ورود / ثبت‌نام با کد تایید
                </a>
              </div>
            )}

            {submitError && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              id="confirm-checkout-btn"
              disabled={isSubmitting || unresolvedInstallmentLines.length > 0 || !allShippingSelected || (walletApplied < cardPayable && !receiptImage)}
              className="w-full font-black py-3 px-4 rounded-xl shadow-lg text-xs sm:text-sm transition-transform active:scale-98 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white shadow-violet-600/25"
            >
              {isSubmitting ? (
                <span>در حال صدور فاکتور و ثبت سفارش...</span>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>{submitLabel}</span>
                </>
              )}
            </button>

            <p className="text-[10px] text-[var(--cs-text-muted)] text-center">
              رسید شما پس از تأیید مالی، وضعیت سفارش را به «پرداخت‌شده» تغییر می‌دهد.
            </p>
          </div>
        </div>
      </form>
    </div>
  );
};
