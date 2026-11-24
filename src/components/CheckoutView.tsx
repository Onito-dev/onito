import { usePathname } from 'next/navigation';
import { PaymentGatewayPicker } from './PaymentGatewayPicker';
import { productGatewayNames } from '../lib/product-gateways';
import type { StorePaymentMethod } from '../types';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  X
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
import { readStoredAccessToken, useAuth } from '../context/AuthContext';
import { useWallet } from '../lib/wallet';
import { groupShippingLines, shippingCarrierLabel } from '@onito/shared-types/shipping';

interface CheckoutViewProps {
  items: CartItem[];
  user: User;
  onBack: () => void;
  onGatewayStarted?: () => void;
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
  productId?: string | null;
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

const fieldClass =
  'w-full rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] px-3 py-2.5 text-sm text-[var(--cs-text)] outline-none transition-colors placeholder:text-[var(--cs-text-muted)] focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15';

const fieldLabelClass = 'mb-1.5 block text-xs font-bold text-[var(--cs-text-secondary)]';

interface CheckoutSectionProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

function CheckoutSection({ icon, title, description, action, children, className = '' }: CheckoutSectionProps) {
  return (
    <section
      className={`min-w-0 rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-4 shadow-sm sm:p-6 ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-black text-[var(--cs-text)]">{title}</h2>
            {description && (
              <p className="mt-1 text-sm leading-relaxed text-[var(--cs-text-muted)]">{description}</p>
            )}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function useCheckout({ items, user, onBack, paymentPlans = [], onOrderSuccess, onGatewayStarted }: CheckoutViewProps) {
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
  // The coupon lives on THIS page. It is validated by the backend against the
  // exact lines being ordered, so the discount shown here is the same amount the
  // order transaction applies — it can no longer be lost between the cart
  // drawer and this route.
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountToman: number } | null>(null);
  const [couponMessage, setCouponMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const discountAmount = appliedCoupon?.discountToman ?? 0;
  const couponCode = appliedCoupon?.code ?? '';
  // Public methods identify shared shipping and explicitly separate products.
  const [shippingMethods, setShippingMethods] = useState<Record<string, ShippingMethodOption[]>>({});
  const [shippingLoading, setShippingLoading] = useState(true);
  const [shippingError, setShippingError] = useState<string | null>(null);
  const [shippingRetry, setShippingRetry] = useState(0);
  const [shippingMethodByGroup, setShippingMethodByGroup] = useState<Record<string, string>>({});
  // The wallet balance comes from the BACKEND (`GET /api/wallet`), never from
  // an invented local number: the server is what debits it at order time.
  const { wallet, refresh: refreshWallet } = useWallet();
  const walletBalance = wallet.balanceToman;
  const [payWithWallet, setPayWithWallet] = useState(false);
  const [selectedGateway, setPaymentGateway] = useState<StorePaymentMethod | null>(null);
  const [torobOffer, setTorobOffer] = useState<{ key: string; eligible: boolean; totalToman: number; feeToman: number; priceIncreasePercent: number; title?: string; description?: string } | null>(null);
  const [digiOffer, setDigiOffer] = useState<typeof torobOffer>(null);
  const [digiLoading, setDigiLoading] = useState(false);
  const [torobLoading, setTorobLoading] = useState(false);
  const [torobQuoteRevision, setTorobQuoteRevision] = useState(0);
  const [gatewayPendingOrderId, setGatewayPendingOrderId] = useState<string | null>(null);
  const checkoutPath = usePathname();
  const { tokens, isAuthenticated, addAddress } = useAuth();

  const cartIdentity = JSON.stringify(items);
  const couponContext = `${user.id}:${cartIdentity}`;
  const couponContextRef = useRef(couponContext);
  couponContextRef.current = couponContext;
  useEffect(() => {
    setPaymentGateway(null);
    setGatewayPendingOrderId(null);
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponMessage(null);
    setCouponLoading(false);
    setReceiptImage('');
    setPayWithWallet(false);
    setSubmitError(null);
  }, [cartIdentity, user.id]);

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

  const shippingProductIds = JSON.stringify([...new Set(items.map(item => item.gameId))].sort());
  useEffect(() => {
    const controller = new AbortController();
    setShippingLoading(true);
    setShippingError(null);
    const productIds: string[] = JSON.parse(shippingProductIds);
    Promise.all(productIds.map(async productId => {
      const response = await fetch(`/api/shipping/methods/public?productId=${encodeURIComponent(productId)}`, { signal: controller.signal });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.data)) {
        throw new Error(result.message || 'خطا در دریافت روش‌های ارسال');
      }
      return [productId, result.data as ShippingMethodOption[]] as const;
    })).then(entries => {
      if (!controller.signal.aborted) setShippingMethods(Object.fromEntries(entries));
    }).catch(error => {
      if (!controller.signal.aborted) setShippingError(error instanceof Error ? error.message : 'خطا در دریافت روش‌های ارسال');
    }).finally(() => {
      if (!controller.signal.aborted) setShippingLoading(false);
    });
    return () => controller.abort();
  }, [shippingProductIds, shippingRetry]);

  const shippingGroups = useMemo(() => groupShippingLines(items, item => item.gameId,
    item => shippingMethods[item.gameId] ?? []), [items, shippingMethods]);
  useEffect(() => {
    setShippingMethodByGroup(previous => {
      const next: Record<string, string> = {};
      for (const group of shippingGroups) {
        const method = group.methods.find(method => method.id === previous[group.key]) ?? group.methods[0];
        if (method) next[group.key] = method.id;
      }
      return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
    });
  }, [shippingGroups]);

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

  const shippingByGroup = useMemo(() => shippingGroups.map(group => {
    const line = itemLines.find(line => line.item.id === group.lines[0].id)!;
    const method = group.methods.find(candidate => candidate.id === shippingMethodByGroup[group.key]);
    return { ...group, line, method, feeToman: shippingMethodFee(method) };
  }), [shippingGroups, itemLines, shippingMethodByGroup]);
  const shippingFee = shippingByGroup.reduce((sum, group) => sum + group.feeToman, 0);
  const allShippingSelected =
    !shippingLoading && !shippingError && itemLines.length > 0 && shippingByGroup.every((line) => Boolean(line.method));

  const totals = summarizeCart(lines, discountAmount, shippingFee);
  // What the same cart costs without the coupon: the difference is the part of
  // the coupon that actually lowers TODAY's payment. On an installment cart the
  // rest is spread over later installments, so the "pay today" number can drop
  // by less than the full coupon — show that explicitly instead of looking like
  // the discount was skipped.
  const payableTodayBeforeCoupon = summarizeCart(lines, 0, shippingFee).payableTodayToman;
  const todayCouponToman = Math.max(0, payableTodayBeforeCoupon - totals.payableTodayToman);
  const deferredCouponToman = Math.max(0, discountAmount - todayCouponToman);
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

  // Coupon validation is done HERE, against the same lines the order payload
  // sends. The old drawer-level check could be lost on the route change to
  // /checkout (App remounts and its coupon state reset to zero), which is why a
  // valid code sometimes showed no discount on this page.
  const handleApplyCoupon = async (rewardCode?: string) => {
    const code = (rewardCode ?? couponInput).trim();
    if (!code) return;

    const accessToken = readStoredAccessToken() ?? tokens?.accessToken;
    if (!accessToken) {
      setCouponMessage({ text: 'برای استفاده از کد تخفیف ابتدا وارد حساب شوید.', tone: 'error' });
      return;
    }
    if (unresolvedInstallmentLines.length > 0) {
      setCouponMessage({
        text: 'طرح اقساطی سبد هنوز آماده نیست؛ چند لحظه بعد دوباره تلاش کنید.',
        tone: 'error',
      });
      return;
    }

    const validationContext = couponContextRef.current;
    setCouponLoading(true);
    setCouponMessage(null);
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          code,
          // Price the pre-check exactly like the order: campaign tiers override
          // product prices, add-ons are charged once per line, and the RESOLVED
          // backend plan id tells the coupon engine whether the line is an
          // installment. Otherwise the shown discount and the order's applied
          // discount could disagree.
          items: lines.map((line) => ({
            productId: line.item.gameId,
            editionId: line.item.editionId,
            campaignId: line.item.campaignId,
            campaignTierId: line.item.tierId,
            installmentPlanId:
              line.plan && line.plan.installmentCount > 1 ? line.plan.id : undefined,
            quantity: line.item.quantity,
            addons: line.item.selectedAddons?.map((addon) => ({
              addonId: addon.addonId,
              quantity: 1,
            })),
          })),
        }),
      });
      const result = await res.json().catch(() => null);
      if (validationContext !== couponContextRef.current) return;
      if (res.ok && result?.success && result.data?.valid) {
        const amount = Number(result.data.discountToman) || 0;
        const appliedCode = result.data.code || code;
        setAppliedCoupon({ code: appliedCode, discountToman: amount });
        setCouponInput(appliedCode);
        setCouponMessage({
          text: `کد «${appliedCode}» اعمال شد و ${formatToman(amount)} از مبلغ قابل پرداخت کم شد.`,
          tone: 'success',
        });
      } else {
        setCouponMessage({
          text: result?.message || 'کد تخفیف نامعتبر یا منقضی شده است.',
          tone: 'error',
        });
      }
    } catch {
      if (validationContext === couponContextRef.current) setCouponMessage({ text: 'خطا در بررسی کد تخفیف؛ دوباره تلاش کنید.', tone: 'error' });
    } finally {
      if (validationContext === couponContextRef.current) setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponMessage(null);
  };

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
  const torobQuoteKey = JSON.stringify([cartIdentity, itemsTotal, shippingFee, discountAmount, checkoutPath]);
  const torobQuote = torobOffer?.key === torobQuoteKey ? torobOffer : null;
  const digiQuote = digiOffer?.key === torobQuoteKey ? digiOffer : null;
  const preferences = [...new Set(items.flatMap(item => item.preferredGateway && Object.hasOwn(productGatewayNames, item.preferredGateway) ? [item.preferredGateway] : []))];
  const requestedGateway = selectedGateway ?? (preferences.length === 1 ? preferences[0] : 'card_to_card');
  const requestedQuote = requestedGateway === 'digipay' ? digiQuote : requestedGateway === 'torob_pay' ? torobQuote : null;
  const gatewayUnavailable = !gatewayPendingOrderId && requestedGateway !== 'card_to_card' &&
    (hasInstallmentItems || unresolvedInstallmentLines.length > 0 || requestedQuote?.eligible === false);
  const paymentGateway = gatewayUnavailable ? 'card_to_card' : requestedGateway;
  const gatewaySelectionNotice = gatewayUnavailable
    ? `پرداخت با ${productGatewayNames[requestedGateway]} برای این سبد در دسترس نیست. روش پرداخت را در این مرحله انتخاب کنید.`
    : !selectedGateway && preferences.length > 1
      ? 'برای کالاها درگاه‌های متفاوتی انتخاب شده است. برای کل سفارش یک روش پرداخت انتخاب کنید.'
      : undefined;
  const isTorobPay = paymentGateway === 'torob_pay';
  const isDigipay = paymentGateway === 'digipay';
  const isOnlineGateway = isTorobPay || isDigipay;
  const gatewayName = isDigipay ? productGatewayNames.digipay : productGatewayNames.torob_pay;
  const walletCoversAll =
    !isOnlineGateway && !hasInstallmentItems && walletBalance > 0 && walletBalance >= cardPayable;
  const walletCoversAdvance =
    !isOnlineGateway && hasInstallmentItems && advanceToman > 0 && walletBalance >= advanceToman;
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
  const gatewayQuote = isDigipay ? digiQuote : torobQuote;
  const gatewayLoading = isDigipay ? digiLoading : torobLoading;
  const gatewayFeeToman = isOnlineGateway ? gatewayQuote?.feeToman ?? 0 : 0;
  const finalPayable = isOnlineGateway ? gatewayQuote?.totalToman ?? cardPayable : Math.max(0, cardPayable - walletApplied);
  const quoteBody = JSON.stringify({
    goodsToman: itemsTotal, shippingToman: shippingFee, discountToman: discountAmount,
    items: itemLines.map(line => ({ productId: line.item.gameId, baseToman: line.baseToman })),
  });
  const unavailableQuote = { eligible: false, key: torobQuoteKey, totalToman: cardPayable, feeToman: 0, priceIncreasePercent: 0 };
  useEffect(() => {
    if (gatewayPendingOrderId) { setTorobLoading(false); return; }
    if (!items.length || hasInstallmentItems || !checkoutPath.includes('checkout')) { setTorobOffer(null); setTorobLoading(false); return; }
    const controller = new AbortController();
    setTorobLoading(true);
    const check = async () => {
      try {
        const response = await fetch('/api/payments/torob-pay/eligible', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: quoteBody });
        const body = await response.json();
        if (!controller.signal.aborted) {
          setTorobOffer(body.success && body.data ? { ...body.data, key: torobQuoteKey } : unavailableQuote);
        }
      } catch { if (!controller.signal.aborted) setTorobOffer(unavailableQuote); }
      finally { if (!controller.signal.aborted) setTorobLoading(false); }
    };
    void check();
    return () => controller.abort();
  }, [torobQuoteKey, quoteBody, hasInstallmentItems, gatewayPendingOrderId, torobQuoteRevision]);
  useEffect(() => {
    if (gatewayPendingOrderId) { setDigiLoading(false); return; }
    if (!items.length || hasInstallmentItems || !checkoutPath.includes('checkout')) { setDigiOffer(null); setDigiLoading(false); return; }
    const controller = new AbortController();
    setDigiLoading(true);
    const check = async () => {
      try {
        const response = await fetch('/api/payments/digipay/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: quoteBody });
        const body = await response.json();
        if (!controller.signal.aborted) {
          setDigiOffer(body.success && body.data ? { ...body.data, key: torobQuoteKey } : unavailableQuote);
        }
      } catch { if (!controller.signal.aborted) setDigiOffer(unavailableQuote); }
      finally { if (!controller.signal.aborted) setDigiLoading(false); }
    };
    void check();
    return () => controller.abort();
  }, [torobQuoteKey, quoteBody, hasInstallmentItems, gatewayPendingOrderId, torobQuoteRevision]);
  // The wallet covers everything due TODAY (a cash order in full, or the first
  // installment of an installment order). Nothing is transferred card-to-card
  // now, so the receipt prompts must not pretend otherwise — only the LATER
  // installments stay card-to-card, and they are not part of this payment.
  // A coupon large enough to zero the bill is also "nothing due today".
  const nothingDueToday = finalPayable === 0;
  const fullyCoveredByWallet = nothingDueToday && walletApplied > 0;
  // The button names what pressing it actually does.
  const submitLabel = isOnlineGateway ? (gatewayPendingOrderId ? `ادامه پرداخت با ${gatewayName}` : `ثبت سفارش و پرداخت با ${gatewayName}`) : nothingDueToday
    ? walletPaysAdvance
      ? 'ثبت سفارش و پرداخت قسط اول از کیف پول'
      : fullyCoveredByWallet
        ? 'ثبت سفارش و پرداخت کامل از کیف پول'
        : 'ثبت سفارش'
    : hasInstallmentItems
      ? 'ثبت سفارش و ارسال رسید قسط اول'
      : 'ثبت سفارش و ارسال رسید';
  // The address is optional only until the order is submitted: a FAKE id used
  // to be sent here (`checkout-address`), which the orders API rejects as an
  // invalid uuid — so a customer with no saved address could not order at all.
  // Now the address is undefined until one exists, and the submit guards it.
  const currentAddress: UserAddress | undefined =
    user.addresses.find(address => address.id === selectedAddressId) || user.addresses[0];
  // A lightweight progress rail: it makes a long checkout page readable at a
  // glance without adding another interaction.
  const checkoutSteps = [
    { label: 'آدرس تحویل', done: Boolean(currentAddress) },
    { label: 'روش ارسال', done: allShippingSelected },
    { label: 'پرداخت و رسید', done: items.length > 0 && (finalPayable === 0 || Boolean(receiptImage)) },
  ];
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
    setVendor(null);
    setVendorLookupDone(false);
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

    if (isSubmitting) return;
    if (new Set(items.map(item => item.vendorId)).size > 1) {
      setSubmitError('کالاهای ناشران مختلف را در سفارش‌های جداگانه ثبت کنید.');
      return;
    }
    // Real orders live in the backend — a guest cannot place one.
    if (!isAuthenticated) {
      setAuthRequired(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setAuthRequired(false);

    if (!allShippingSelected) {
      alert('روش ارسال مشترک و محصولات با ارسال جداگانه را انتخاب کنید.');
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
    if (!isOnlineGateway && finalPayable > 0 && !hasPayeeCard) {
      setSubmitError(
        'اطلاعات کارت ناشر در دسترس نیست، بنابراین امکان انتقال وجه وجود ندارد. لطفاً بعداً تلاش کنید یا با پشتیبانی تماس بگیرید.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!isOnlineGateway && walletApplied < cardPayable && !receiptImage) {
      alert('برای مبلغ باقی‌مانده، آپلود تصویر رسید کارت‌به‌کارت الزامی است.');
      return;
    }

    if (isOnlineGateway && !gatewayPendingOrderId && (!gatewayQuote?.eligible || gatewayLoading || hasInstallmentItems)) {
      setSubmitError(`امکان پرداخت با ${gatewayName} برای مبلغ فعلی تأیید نشده است.`); return;
    }
    setIsSubmitting(true);
    setSubmitError(null);

    const now = new Date();
    const authHeaders = {
      'Content-Type': 'application/json',
      ...(tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
    };

    const startGateway = async (orderId: string) => {
      const response = await fetch(`/api/payments/${isDigipay ? 'digipay' : 'torob-pay'}/${orderId}/start`, { method: 'POST', headers: authHeaders });
      const result = await response.json();
      if (!response.ok || !result.success || !result.data?.paymentPageUrl) throw new Error(result.data?.error || result.message || `شروع پرداخت ${gatewayName} ناموفق بود.`);
      onGatewayStarted?.();
      window.location.assign(result.data.paymentPageUrl);
    };
    try {
      if (isOnlineGateway && gatewayPendingOrderId) { await startGateway(gatewayPendingOrderId); return; }
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          // Prices, titles and the coupon discount are resolved server-side;
          // only the buyer's choices travel: product, tier, plan and add-ons.
          items: itemLines.map(line => ({
            productId: line.item.gameId,
            editionId: line.item.editionId,
            quantity: line.item.quantity,
            campaignId: line.item.campaignId,
            campaignTierId: line.item.tierId,
            // The REAL backend plan id (cash lines send none).
            installmentPlanId: line.plan.installmentCount > 1 ? line.plan.id : undefined,
            // The method chosen FOR THIS GAME; the server prices every line
            // from its own method and sums the fees.
            shippingMethodId: shippingMethodByGroup[shippingGroups.find(group => group.lines.some(item => item.id === line.item.id))!.key],
            addons: line.item.selectedAddons?.map(addon => ({ addonId: addon.addonId, quantity: 1 })),
          })),
          couponCode,
          // `'wallet'` means the wallet settles this order IN FULL, which the
          // backend only allows on a non-installment cart. On an installment
          // cart the applied amount happens to equal today's payable (it IS the
          // advance), so comparing those two numbers sent `'wallet'` and the
          // order was refused with "full wallet payment is not available for
          // installment orders". The flag below is the honest test.
          paymentMethod: isOnlineGateway ? paymentGateway : walletCoversAll && walletApplied > 0 ? 'wallet' : 'card_to_card',
          expectedPayableToman: isOnlineGateway ? finalPayable : undefined,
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
          receiptImageUrl: isOnlineGateway ? undefined : receiptImage,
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
        if (isOnlineGateway) setTorobQuoteRevision(value => value + 1);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const created = result.data as Order;
      if (isOnlineGateway) {
        setGatewayPendingOrderId(created.id);
        await startGateway(created.id);
        return;
      }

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

      // The server response is authoritative. Follow-up receipt requests must
      // never manufacture paid/under-review states in the browser.
      onOrderSuccess(created);
    } catch (error) {
      console.warn('Order API unavailable.', error);
      setSubmitError(error instanceof Error ? error.message : 'ارتباط با سرور برقرار نشد. لطفاً چند لحظه بعد دوباره تلاش کنید.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return { isDigipay, isOnlineGateway, gatewayName, gatewayQuote, gatewayLoading, digiQuote, digiLoading, paymentGateway, setPaymentGateway, isTorobPay, torobQuote, torobLoading, gatewayFeeToman, gatewayPendingOrderId, gatewaySelectionNotice, items, user, onBack, paymentPlans, onOrderSuccess, selectedAddressId, setSelectedAddressId, addressFormOpen, setAddressFormOpen, addressBusy, setAddressBusy, addressError, setAddressError, addressNotice, setAddressNotice, addressForm, setAddressForm, depositTime, setDepositTime, receiptImage, setReceiptImage, orderNotes, setOrderNotes, isSubmitting, setIsSubmitting, submitError, setSubmitError, authRequired, setAuthRequired, copiedCard, setCopiedCard, couponInput, setCouponInput, appliedCoupon, setAppliedCoupon, couponMessage, setCouponMessage, couponLoading, setCouponLoading, discountAmount, couponCode, shippingMethods, setShippingMethods, shippingLoading, setShippingLoading, shippingError, setShippingError, shippingRetry, setShippingRetry, shippingMethodByGroup, setShippingMethodByGroup, wallet, refreshWallet, walletBalance, payWithWallet, setPayWithWallet, tokens, isAuthenticated, addAddress, pendingAddressIdRef, handleSaveAddress, resolvePlan, unresolvedInstallmentLines, shippingProductIds, lines, itemLines, shippingByGroup, shippingFee, allShippingSelected, totals, payableTodayBeforeCoupon, todayCouponToman, deferredCouponToman, checkoutCashback, checkoutSavedToman, itemsTotal, hasInstallmentItems, installmentCommitment, totalInterest, handleApplyCoupon, handleRemoveCoupon, cardPayable, advanceToman, walletCoversAll, walletCoversAdvance, walletApplied, walletPaysAdvance, finalPayable, nothingDueToday, fullyCoveredByWallet, submitLabel, currentAddress, checkoutSteps, primaryVendorId, vendorName, vendor, setVendor, vendorLookupDone, setVendorLookupDone, payee, hasPayeeCard, payeeCardNumber, handleCopyCard, handleSubmitOrder };
}

export type CheckoutModel = ReturnType<typeof useCheckout>;

export const CheckoutView: React.FC<CheckoutViewProps> = (props) => {
  const model = useCheckout(props);
  const { items, user, onBack, paymentPlans, onOrderSuccess, selectedAddressId, setSelectedAddressId, addressFormOpen, setAddressFormOpen, addressBusy, setAddressBusy, addressError, setAddressError, addressNotice, setAddressNotice, addressForm, setAddressForm, depositTime, setDepositTime, receiptImage, setReceiptImage, orderNotes, setOrderNotes, isSubmitting, setIsSubmitting, submitError, setSubmitError, authRequired, setAuthRequired, copiedCard, setCopiedCard, couponInput, setCouponInput, appliedCoupon, setAppliedCoupon, couponMessage, setCouponMessage, couponLoading, setCouponLoading, discountAmount, couponCode, shippingMethods, setShippingMethods, shippingLoading, setShippingLoading, shippingError, setShippingError, shippingRetry, setShippingRetry, shippingMethodByGroup, setShippingMethodByGroup, wallet, refreshWallet, walletBalance, payWithWallet, setPayWithWallet, tokens, isAuthenticated, addAddress, pendingAddressIdRef, handleSaveAddress, resolvePlan, unresolvedInstallmentLines, shippingProductIds, lines, itemLines, shippingByGroup, shippingFee, allShippingSelected, totals, payableTodayBeforeCoupon, todayCouponToman, deferredCouponToman, checkoutCashback, checkoutSavedToman, itemsTotal, hasInstallmentItems, installmentCommitment, totalInterest, handleApplyCoupon, handleRemoveCoupon, cardPayable, advanceToman, walletCoversAll, walletCoversAdvance, walletApplied, walletPaysAdvance, finalPayable, nothingDueToday, fullyCoveredByWallet, submitLabel, currentAddress, checkoutSteps, primaryVendorId, vendorName, vendor, setVendor, vendorLookupDone, setVendorLookupDone, payee, hasPayeeCard, payeeCardNumber, handleCopyCard, handleSubmitOrder } = model;

  // Direct /checkout visits (or a cart cleared in another tab) should not show
  // a full payment form for nothing. Keep this after every hook, before the
  // main render.
  if (items.length === 0) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-16 animate-in fade-in">
        <div className="rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-8 text-center shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
            <ShoppingBag className="h-8 w-8" />
          </div>
          <h1 className="mt-5 text-xl font-black text-[var(--cs-text)]">سبد خرید شما خالی است</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--cs-text-muted)]">
            برای ادامه و پرداخت، ابتدا یک بازی یا پیش‌خرید را به سبد اضافه کنید.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-purple-600 px-6 py-3 text-sm font-black text-white shadow-lg shadow-violet-600/25 transition-colors hover:from-violet-500 hover:to-purple-500"
          >
            <ChevronRight className="h-4 w-4" />
            <span>بازگشت به فروشگاه</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5 px-3 py-4 animate-in fade-in sm:px-6 sm:py-8">
      {/* Page heading — one clear title instead of several competing labels. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-3">
          <button
            id="checkout-back-btn"
            type="button"
            onClick={onBack}
            className="group inline-flex items-center gap-1.5 rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] px-3 py-2 text-xs font-bold text-[var(--cs-text-secondary)] transition-colors hover:border-violet-500/40 hover:text-violet-600 dark:hover:text-violet-400"
          >
            <ChevronRight className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
            <span>بازگشت به سبد خرید</span>
          </button>
          <div>
            <h1 className="text-2xl font-black text-[var(--cs-text)] sm:text-3xl">تسویه حساب و پرداخت</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--cs-text-muted)]">
              آدرس تحویل، روش ارسال و پرداخت را بررسی کنید. کد تخفیف هم در همین صفحه روی مبلغ نهایی اعمال می‌شود.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 self-start rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>ثبت سفارش امن، پرداخت کارت‌به‌کارت</span>
        </div>
      </div>

      {/* Progress rail: keeps the long page scannable. */}
      <ol className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-2 shadow-sm sm:p-3">
        {checkoutSteps.map((step, index) => (
          <li
            key={step.label}
            className={`flex min-w-0 items-center gap-2 rounded-xl px-2 py-2 sm:px-3 ${
              step.done ? 'bg-emerald-500/10' : ''
            }`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                step.done
                  ? 'bg-emerald-600 text-white'
                  : 'border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)]'
              }`}
            >
              {step.done ? <Check className="h-3.5 w-3.5" /> : formatNumberFa(index + 1)}
            </span>
            <span
              className={`truncate text-xs font-bold ${
                step.done ? 'text-emerald-700 dark:text-emerald-300' : 'text-[var(--cs-text-muted)]'
              }`}
            >
              {step.label}
            </span>
          </li>
        ))}
      </ol>

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-6">
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <CheckoutSection
            icon={<MapPin className="h-5 w-5" />}
            title="آدرس تحویل"
            description="سفارش به نشانی انتخاب‌شده ارسال می‌شود."
            action={
              <button
                type="button"
                id="checkout-add-address-btn"
                onClick={() => {
                  setAddressFormOpen(open => !open);
                  setAddressError(null);
                  setAddressNotice(null);
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-bold text-violet-700 transition-colors hover:bg-violet-500/20 dark:text-violet-300"
              >
                <Plus className="h-4 w-4" />
                <span>{addressFormOpen ? 'بستن فرم' : 'آدرس جدید'}</span>
              </button>
            }
          >
            {user.addresses.length === 0 && !addressFormOpen && (
              <p className="mb-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-700 dark:text-amber-300">
                هنوز آدرسی ثبت نکرده‌اید. برای ثبت سفارش، با دکمهٔ «آدرس جدید» نشانی تحویل را وارد کنید.
              </p>
            )}

            {addressNotice && (
              <p className="mb-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-sm text-emerald-700 dark:text-emerald-300">
                {addressNotice}
              </p>
            )}

            {addressFormOpen && (
              <div className="mb-4 rounded-2xl border border-violet-500/30 bg-[var(--cs-surface-raised)] p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className={fieldLabelClass}>عنوان آدرس (اختیاری)</span>
                    <input
                      value={addressForm.title}
                      onChange={event => setAddressForm({ ...addressForm, title: event.target.value })}
                      placeholder="خانه / محل کار"
                      className={fieldClass}
                    />
                  </label>
                  <label>
                    <span className={fieldLabelClass}>نام گیرنده *</span>
                    <input
                      value={addressForm.recipientName}
                      onChange={event => setAddressForm({ ...addressForm, recipientName: event.target.value })}
                      placeholder="نام و نام خانوادگی"
                      className={fieldClass}
                    />
                  </label>
                  <label>
                    <span className={fieldLabelClass}>شماره تماس گیرنده *</span>
                    <input
                      dir="ltr"
                      value={addressForm.phone}
                      onChange={event => setAddressForm({ ...addressForm, phone: event.target.value })}
                      placeholder="09xxxxxxxxx"
                      className={`${fieldClass} text-left`}
                    />
                  </label>
                  <label>
                    <span className={fieldLabelClass}>کد پستی *</span>
                    <input
                      dir="ltr"
                      value={addressForm.postalCode}
                      onChange={event => setAddressForm({ ...addressForm, postalCode: event.target.value })}
                      placeholder="1234567890"
                      className={`${fieldClass} text-left`}
                    />
                  </label>
                  <label>
                    <span className={fieldLabelClass}>استان *</span>
                    <input
                      value={addressForm.province}
                      onChange={event => setAddressForm({ ...addressForm, province: event.target.value })}
                      placeholder="تهران"
                      className={fieldClass}
                    />
                  </label>
                  <label>
                    <span className={fieldLabelClass}>شهر *</span>
                    <input
                      value={addressForm.city}
                      onChange={event => setAddressForm({ ...addressForm, city: event.target.value })}
                      placeholder="تهران"
                      className={fieldClass}
                    />
                  </label>
                </div>

                <label className="mt-3 block">
                  <span className={fieldLabelClass}>نشانی کامل پستی *</span>
                  <textarea
                    value={addressForm.fullAddress}
                    onChange={event => setAddressForm({ ...addressForm, fullAddress: event.target.value })}
                    rows={3}
                    placeholder="خیابان، کوچه، پلاک، واحد"
                    className={`${fieldClass} resize-y`}
                  />
                </label>

                {addressError && (
                  <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">
                    {addressError}
                  </p>
                )}

                <button
                  type="button"
                  id="checkout-save-address-btn"
                  onClick={handleSaveAddress}
                  disabled={addressBusy}
                  className="mt-3 w-full rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {addressBusy ? 'در حال ذخیره آدرس...' : 'ذخیره و انتخاب این آدرس'}
                </button>
              </div>
            )}

            <div className="space-y-2.5">
              {user.addresses.map(address => (
                <label
                  key={address.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-all ${
                    selectedAddressId === address.id
                      ? 'border-violet-500/50 bg-violet-500/10 shadow-sm'
                      : 'border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] hover:border-violet-500/35'
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryAddress"
                    value={address.id}
                    checked={selectedAddressId === address.id}
                    onChange={() => setSelectedAddressId(address.id)}
                    className="mt-1 h-4 w-4 shrink-0 accent-violet-600"
                  />
                  <div className="min-w-0 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-black text-[var(--cs-text)]">
                        {address.title || address.recipientName || 'آدرس تحویل'}
                      </strong>
                      {address.isDefault && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          پیش‌فرض
                        </span>
                      )}
                    </div>
                    <p className="break-words leading-relaxed text-[var(--cs-text-secondary)]">{address.fullAddress}</p>
                    <p className="break-words text-xs text-[var(--cs-text-muted)]">
                      گیرنده: {address.receiverName || address.recipientName || '-'} • {address.receiverPhone || address.phone || '-'}
                    </p>
                    <p className="break-words text-xs text-[var(--cs-text-muted)]">کد پستی: {address.postalCode}</p>
                  </div>
                </label>
              ))}
            </div>
          </CheckoutSection>

          <CheckoutSection
            icon={<CreditCard className="h-5 w-5" />}
            title="طرح پرداخت"
            description="طرح هر محصول در صفحهٔ خودش انتخاب شده و اینجا فقط نمایش داده می‌شود."
          >
            {/* Wallet credit: the WHOLE order (cash carts), or the first
                installment (قسط اول / پیش‌پرداخت) of an installment order. */}
            <PaymentGatewayPicker model={model} />
            {walletCoversAll && (
              <label className="mb-3 flex cursor-pointer items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-700 dark:text-emerald-300">
                <input
                  type="checkbox"
                  checked={payWithWallet}
                  onChange={(event) => setPayWithWallet(event.target.checked)}
                  className="h-4 w-4 shrink-0 accent-emerald-600"
                />
                <span>پرداخت کامل سفارش از کیف پول ({formatToman(walletBalance)})</span>
              </label>
            )}
            {walletCoversAdvance && (
              <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-700 dark:text-emerald-300">
                <input
                  className="mt-1 h-4 w-4 shrink-0 accent-emerald-600"
                  type="checkbox"
                  checked={payWithWallet}
                  onChange={(event) => setPayWithWallet(event.target.checked)}
                />
                <span>
                  <strong className="block font-black">پرداخت قسط اول ({formatToman(advanceToman)}) از کیف پول</strong>
                  <span className="mt-1 block text-xs leading-relaxed">
                    موجودی شما {formatToman(walletBalance)} است. فقط قسط اول از کیف پول پرداخت می‌شود؛ بقیهٔ اقساط کارت‌به‌کارت است.
                  </span>
                </span>
              </label>
            )}
            {walletBalance > 0 && !walletCoversAll && !walletCoversAdvance && (
              <p className="mb-3 rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-3 text-xs leading-relaxed text-[var(--cs-text-muted)]">
                {hasInstallmentItems
                  ? `موجودی کیف پول (${formatToman(walletBalance)}) برای قسط اول (${formatToman(advanceToman)}) کافی نیست؛ با کارت‌به‌کارت پرداخت کنید.`
                  : `موجودی کیف پول (${formatToman(walletBalance)}) برای تسویهٔ کامل این سفارش کافی نیست.`}
              </p>
            )}

            <div className="space-y-3">
              {itemLines.map(line => (
                <div
                  key={line.item.id}
                  className="min-w-0 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="block text-sm font-black text-[var(--cs-text)]">{line.item.gameTitleFa}</strong>
                      <span className="mt-0.5 block text-xs text-[var(--cs-text-muted)]">
                        {formatNumberFa(line.item.quantity)} عدد
                        {line.item.editionName ? ` • ${line.item.editionName}` : ''}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full border border-violet-500/20 bg-violet-500/10 px-2.5 py-1 text-[11px] font-bold text-violet-700 dark:text-violet-300">
                      {line.plan.title}
                    </span>
                  </div>

                  {line.plan.descriptionFa && (
                    <p className="mt-2 text-xs leading-relaxed text-[var(--cs-text-muted)]">{line.plan.descriptionFa}</p>
                  )}

                  {line.plan.installmentCount > 1 ? (
                    <div className="mt-3 space-y-2.5 border-t border-[var(--cs-border-subtle)] pt-3">
                      {line.breakdown.stages.map(stage => (
                        <div key={stage.stageNumber} className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-[var(--cs-text-secondary)]">{stage.stageName}</span>
                            {stage.dueDateDescription && (
                              <span className="mt-0.5 block text-xs text-[var(--cs-text-muted)]">{stage.dueDateDescription}</span>
                            )}
                          </div>
                          <span className="shrink-0 font-mono text-sm font-bold text-violet-600 dark:text-violet-400">
                            {formatToman(stage.amountToman)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center gap-1.5 border-t border-[var(--cs-border-subtle)] pt-3 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                      <span>تسویه کامل در همین سفارش</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {hasInstallmentItems && (
              <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-violet-500/20 bg-violet-500/5 p-4 text-xs leading-relaxed text-violet-700 dark:text-violet-200">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
                <span>
                  {walletPaysAdvance
                    ? 'قسط اول هنگام ثبت از کیف پول پرداخت می‌شود؛ بقیهٔ اقساط را در سررسید کارت‌به‌کارت واریز کنید.'
                    : 'برای قسط اول، یک رسید کارت‌به‌کارت ارسال می‌شود؛ تا تأیید مالی هیچ قسطی پرداخت‌شده نیست.'}
                </span>
              </div>
            )}
          </CheckoutSection>

          {/* One shared shipment plus explicitly separate products. */}
          <CheckoutSection
            icon={<Truck className="h-5 w-5" />}
            title="روش ارسال"
            description="هزینه ارسال محصولات عادی فقط یک‌بار است؛ محصولات مشخص‌شده ارسال جداگانه دارند."
          >
            {shippingLoading ? (
              <div className="flex items-center gap-2 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4 text-sm text-[var(--cs-text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>در حال دریافت روش‌های ارسال…</span>
              </div>
            ) : shippingError ? (
              <div role="alert" className="rounded-2xl border border-red-300 p-4 text-sm text-red-600">
                <p>{shippingError}</p>
                <button type="button" className="mt-2 underline" onClick={() => setShippingRetry(value => value + 1)}>تلاش دوباره</button>
              </div>
            ) : (
              <div className="space-y-3">
                {shippingByGroup.map(({ key, lines: groupItems, methods, separate, line, method: chosenMethod }) => (
                  <div
                    key={key}
                    className="rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <strong className="block text-sm font-black text-[var(--cs-text)]">{separate ? `ارسال جداگانه — ${line.item.gameTitleFa}` : 'ارسال مشترک محصولات'}</strong>
                        <span className="mt-0.5 block text-xs text-[var(--cs-text-muted)]">
                          {groupItems.map(item => `${item.gameTitleFa} (${formatNumberFa(item.quantity)} عدد)`).join('، ')}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          chosenMethod
                            ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {chosenMethod ? shippingMethodCostLabel(chosenMethod) : 'انتخاب نشده'}
                      </span>
                    </div>

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {methods.length === 0 && (
                        <p role="alert" className="text-sm text-amber-700">برای این محصول روش ارسال فعالی وجود ندارد؛ امکان ثبت سفارش آن فعلاً فراهم نیست.</p>
                      )}
                      {methods.map((method) => {
                        const selected = chosenMethod?.id === method.id;
                        return (
                          <label
                            key={method.id}
                            className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition-all ${
                              selected
                                ? 'border-violet-500/50 bg-[var(--cs-surface-high)] shadow-sm'
                                : 'border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] hover:border-violet-500/35'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <input
                                type="radio"
                                name={`shippingMethod-${key}`}
                                value={method.id}
                                checked={selected}
                                onChange={() =>
                                  setShippingMethodByGroup((previous) => ({
                                    ...previous,
                                    [key]: method.id,
                                  }))
                                }
                                className="h-4 w-4 shrink-0 accent-violet-600"
                              />
                              <span className="min-w-0">
                                <strong className="block truncate text-sm font-bold text-[var(--cs-text)]">{method.nameFa}</strong>
                                {method.carrier && (
                                  <span className="block truncate text-xs text-[var(--cs-text-muted)]">{shippingCarrierLabel(method.carrier)}</span>
                                )}
                              </span>
                            </span>
                            <span className="shrink-0 text-xs font-bold text-violet-600 dark:text-violet-400">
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
          </CheckoutSection>

          {!model.isOnlineGateway && <>
          {/* Receipt fields belong to the manual payment method. */}
          <CheckoutSection
            icon={<Building2 className="h-5 w-5" />}
            title={
              walletApplied <= 0
                ? `پرداخت کارت‌به‌کارت${hasInstallmentItems ? ' قسط اول' : ''}`
                : walletPaysAdvance
                  ? 'قسط اول از کیف پول'
                  : 'پرداخت کامل از کیف پول'
            }
            description={
              walletApplied <= 0
                ? 'مبلغ قابل پرداخت را به کارت ناشر واریز کرده و تصویر رسید را بارگذاری کنید.'
                : walletPaysAdvance
                  ? 'قسط اول از کیف پول پرداخت می‌شود؛ بقیهٔ اقساط در سررسید کارت‌به‌کارت است.'
                  : 'کل مبلغ امروز از کیف پول پرداخت می‌شود.'
            }
          >
            {!nothingDueToday && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-500/25 bg-violet-500/10 p-4">
                <div>
                  <span className="block text-xs font-bold text-[var(--cs-text-secondary)]">مبلغ قابل واریز</span>
                  <strong className="mt-1 block font-mono text-xl font-black text-violet-700 dark:text-violet-300 sm:text-2xl">
                    {formatToman(finalPayable)}
                  </strong>
                </div>
                <span className="rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] px-3 py-2 text-xs font-bold text-[var(--cs-text-muted)]">
                  واریز به کارت ناشر
                </span>
              </div>
            )}

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4">
                <span className="block text-xs text-[var(--cs-text-muted)]">بانک و نام صاحب حساب</span>
                <strong className="mt-1 block text-sm text-[var(--cs-text)]">
                  {hasPayeeCard
                    ? `${payee?.bankName || '—'} - ${payee?.accountHolderName || vendorName}`
                    : 'در دسترس نیست'}
                </strong>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4">
                <div className="min-w-0">
                  <span className="block text-xs text-[var(--cs-text-muted)]">شماره کارت مقصد</span>
                  {hasPayeeCard ? (
                    <strong className="mt-1 block break-all font-mono text-sm font-bold text-violet-700 dark:text-violet-300">
                      {payeeCardNumber}
                    </strong>
                  ) : (
                    <strong className="mt-1 block text-sm font-bold text-amber-600 dark:text-amber-400">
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
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-[var(--cs-text-secondary)] transition-colors hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  title="کپی شماره کارت"
                  aria-label="کپی شماره کارت"
                >
                  {copiedCard ? (
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {nothingDueToday ? (
              <p className="mt-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-sm font-bold leading-relaxed text-emerald-700 dark:text-emerald-300">
                {walletPaysAdvance
                  ? 'قسط اول امروز از کیف پول پرداخت می‌شود؛ قسط‌های بعدی را کارت‌به‌کارت به همین کارت واریز کنید.'
                  : fullyCoveredByWallet
                    ? 'کل مبلغ امروز از کیف پول پرداخت می‌شود؛ واریز کارت‌به‌کارت لازم نیست.'
                    : 'کل مبلغ امروز با کد تخفیف پوشش داده شد؛ واریز کارت‌به‌کارت لازم نیست.'}
              </p>
            ) : (
              <div className="mt-3 space-y-4 rounded-2xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)] p-4">
                <label className="block max-w-48">
                  <span className={fieldLabelClass}>ساعت واریز</span>
                  <input
                    type="text"
                    value={depositTime}
                    onChange={event => setDepositTime(event.target.value)}
                    placeholder="14:30"
                    className={`${fieldClass} text-center`}
                  />
                </label>

                <ReceiptImageUploader
                  receiptImage={receiptImage}
                  onImageChange={image => setReceiptImage(image || '')}
                  label="تصویر رسید واریز (الزامی)"
                />
              </div>
            )}
          </CheckoutSection>
          </>}

          <div className="rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-4 shadow-sm sm:p-6">
            <label className="block">
              <span className="text-base font-black text-[var(--cs-text)]">
                یادداشت سفارش <span className="text-xs font-normal text-[var(--cs-text-muted)]">(اختیاری)</span>
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-[var(--cs-text-muted)]">
                هر توضیحی برای بسته‌بندی یا تحویل سفارش بنویسید.
              </span>
              <textarea
                value={orderNotes}
                onChange={event => setOrderNotes(event.target.value)}
                rows={3}
                placeholder="مثلا: بسته‌بندی ویژه کادویی، درج نام خاص..."
                className={`${fieldClass} mt-3 resize-y`}
              />
            </label>
          </div>
        </div>

        <aside className="min-w-0 space-y-4 lg:col-span-5 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-0.5">
          <div className="min-w-0 rounded-3xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-4">
              <h2 className="text-lg font-black text-[var(--cs-text)]">خلاصه سفارش</h2>
              <span className="rounded-full bg-violet-500/10 px-2.5 py-1 text-xs font-bold text-violet-700 dark:text-violet-300">
                {formatNumberFa(items.length)} قلم
              </span>
            </div>

            {/* The coupon now lives here, next to the total it changes. */}
            <div className="mt-4 rounded-2xl border border-dashed border-violet-500/35 bg-violet-500/5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-black text-[var(--cs-text)]">
                  <Tag className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  کد تخفیف
                </span>
                {appliedCoupon && (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    اعمال شد
                  </span>
                )}
              </div>

              {appliedCoupon ? (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5">
                  <div className="min-w-0">
                    <strong className="block truncate font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                      {appliedCoupon.code}
                    </strong>
                    <span className="mt-0.5 block text-xs text-emerald-700/80 dark:text-emerald-300/80">
                      تخفیف از مبلغ قابل پرداخت
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                      - {formatToman(appliedCoupon.discountToman)}
                    </span>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      aria-label="حذف کد تخفیف"
                      title="حذف کد تخفیف"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-emerald-700 transition-colors hover:bg-emerald-500/15 dark:text-emerald-300"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(event) => setCouponInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void handleApplyCoupon();
                      }
                    }}
                    placeholder="کد تخفیف را وارد کنید"
                    className="min-h-11 flex-1 rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface)] px-3 py-2.5 text-sm text-[var(--cs-text)] outline-none transition-colors placeholder:text-[var(--cs-text-muted)] focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyCoupon()}
                    disabled={couponLoading || !couponInput.trim()}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {couponLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Tag className="h-4 w-4" />}
                    <span>{couponLoading ? 'بررسی…' : 'اعمال'}</span>
                  </button>
                </div>
              )}

              {couponMessage && (
                <p
                  className={`mt-2 text-xs leading-relaxed ${
                    couponMessage.tone === 'success'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {couponMessage.text}
                </p>
              )}
              {!isAuthenticated && !appliedCoupon && !couponMessage && (
                <p className="mt-2 text-xs leading-relaxed text-[var(--cs-text-muted)]">
                  برای اعمال کد تخفیف ابتدا وارد حساب خود شوید.
                </p>
              )}
            </div>

            <div className="mt-4 max-h-64 space-y-3 overflow-y-auto pl-1">
              {itemLines.map(line => {
                const percent = lineDiscountPercent(line.item);
                return (
                  <div key={line.item.id} className="flex items-start gap-3">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--cs-border-subtle)] bg-[var(--cs-surface-raised)]">
                      {line.item.coverImage ? (
                        <img
                          src={line.item.coverImage}
                          alt={line.item.gameTitleFa}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[var(--cs-text-muted)]">
                          <CreditCard className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-bold leading-6 text-[var(--cs-text)]">{line.item.gameTitleFa}</span>
                        <span className="shrink-0 font-mono text-sm font-black text-violet-600 dark:text-violet-400">
                          {formatToman(line.breakdown.baseAmountToman)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--cs-text-muted)]">
                        <span>{formatNumberFa(line.item.quantity)} عدد</span>
                        <span>•</span>
                        <span className="text-violet-600 dark:text-violet-400">{line.plan.title}</span>
                        {percent > 0 && (
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            ٪{formatNumberFa(percent)} تخفیف
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 space-y-2.5 border-t border-[var(--cs-border-subtle)] pt-4 text-sm text-[var(--cs-text-muted)]">
              <div className="flex items-center justify-between gap-3">
                <span>جمع کالاها و افزودنی‌ها</span>
                <span className="shrink-0 font-mono font-bold text-[var(--cs-text-secondary)]">{formatToman(itemsTotal)}</span>
              </div>

              {discountAmount > 0 && (
                <div className="flex items-center justify-between gap-3 font-bold text-emerald-700 dark:text-emerald-300">
                  <span>تخفیف کد {couponCode}</span>
                  <span className="shrink-0 font-mono">- {formatToman(discountAmount)}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span>
                  هزینه ارسال{shippingByGroup.length > 1 ? ` (${formatNumberFa(shippingByGroup.length)} مرسوله)` : ''}
                </span>
                <span className="shrink-0">
                  {shippingFee > 0 ? (
                    formatToman(shippingFee)
                  ) : !allShippingSelected ? (
                    <span className="text-[var(--cs-text-muted)]">در حال دریافت</span>
                  ) : shippingByGroup.some((line) => line.method?.pricingMode === 'recipient_pays') ? (
                    <strong className="font-bold text-amber-600 dark:text-amber-400">پس‌کرایه</strong>
                  ) : (
                    <strong className="font-bold text-emerald-600 dark:text-emerald-400">رایگان</strong>
                  )}
                </span>
              </div>

              {hasInstallmentItems && totalInterest > 0 && (
                <div className="flex items-center justify-between gap-3 text-violet-600 dark:text-violet-400">
                  <span>هزینهٔ پرداخت اقساطی</span>
                  <span className="shrink-0 font-mono">+ {formatToman(totalInterest)}</span>
                </div>
              )}

              {model.gatewayFeeToman > 0 && <div className="flex justify-between gap-3"><span>افزایش قیمت {model.gatewayName}</span><span>{formatToman(model.gatewayFeeToman)}</span></div>}
              {walletApplied > 0 && (
                <div className="flex items-center justify-between gap-3 font-bold text-emerald-700 dark:text-emerald-300">
                  <span>{walletPaysAdvance ? 'قسط اول از کیف پول' : 'پرداخت از کیف پول'}</span>
                  <span className="shrink-0 font-mono">- {formatToman(walletApplied)}</span>
                </div>
              )}
            </div>

            <div className="mt-4 rounded-2xl border border-violet-500/25 bg-violet-500/10 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-[var(--cs-text-secondary)]">{model.isOnlineGateway ? `مبلغ کل در ${model.gatewayName}` : 'مبلغ قابل پرداخت امروز'}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-[var(--cs-text-muted)]">
                    {walletApplied > 0
                      ? 'پس از کسر اعتبار کیف پول'
                      : discountAmount > 0 && deferredCouponToman > 0
                        ? `${formatToman(todayCouponToman)} از تخفیف امروز و ${formatToman(deferredCouponToman)} در اقساط بعدی اعمال شد.`
                        : discountAmount > 0
                          ? 'پس از اعمال کد تخفیف'
                          : 'پس از افزودن هزینهٔ ارسال'}
                  </span>
                </div>
                <strong className="shrink-0 font-mono text-xl font-black text-violet-700 dark:text-violet-300 sm:text-2xl">
                  {formatToman(finalPayable)}
                </strong>
              </div>
            </div>

            {hasInstallmentItems && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-violet-500/20 bg-violet-500/5 px-3.5 py-3 text-xs">
                <span className="font-bold text-violet-700 dark:text-violet-300">مجموع تعهد اقساط</span>
                <strong className="shrink-0 font-mono text-sm font-black text-violet-700 dark:text-violet-300">
                  {formatToman(installmentCommitment)}
                </strong>
              </div>
            )}

            {(checkoutSavedToman > 0 || checkoutCashback.totalToman > 0) && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {checkoutSavedToman > 0 && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      سود از تخفیف محصول
                    </span>
                    <strong className="mt-1 block font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                      {formatToman(checkoutSavedToman)}
                    </strong>
                  </div>
                )}
                {checkoutCashback.totalToman > 0 && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      🎁 کشبک سفارش
                    </span>
                    <strong className="mt-1 block font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                      {formatToman(checkoutCashback.totalToman)}
                    </strong>
                  </div>
                )}
              </div>
            )}
            {checkoutCashback.totalToman > 0 && (
              <p className="mt-2 text-xs leading-relaxed text-[var(--cs-text-muted)]">
                کشبک پس از تأیید هر پرداخت به کیف پول برمی‌گردد؛ هزینهٔ ارسال و کارمزد اقساط در آن حساب نمی‌شوند.
              </p>
            )}

            {authRequired && (
              <div className="mt-4 space-y-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
                <p className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  برای ثبت سفارش ابتدا وارد حساب خود شوید.
                </p>
                <p className="text-xs leading-relaxed text-rose-700/90 dark:text-rose-300/80">
                  با ورود یا ثبت‌نام (کد تأیید پیامکی) ادامه دهید.
                </p>
                <a
                  href="/profile"
                  className="inline-block rounded-xl bg-rose-500 px-4 py-2 text-xs font-black text-[color:var(--cs-white)] transition-colors hover:bg-rose-400"
                >
                  ورود / ثبت‌نام با کد تایید
                </a>
              </div>
            )}

            {submitError && (
              <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-700 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span className="leading-relaxed">{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              id="confirm-checkout-btn"
              disabled={isSubmitting || unresolvedInstallmentLines.length > 0 || !allShippingSelected || (model.isOnlineGateway ? !model.gatewayQuote?.eligible || model.gatewayLoading : walletApplied < cardPayable && !receiptImage)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-purple-600 px-4 py-4 text-sm font-black text-white shadow-lg shadow-violet-600/25 transition-all hover:from-violet-500 hover:to-purple-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>در حال صدور فاکتور و ثبت سفارش...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>{submitLabel}</span>
                </>
              )}
            </button>

            <p className="mt-3 text-center text-xs leading-relaxed text-[var(--cs-text-muted)]">
              رسید شما پس از تأیید مالی، وضعیت سفارش را به «پرداخت‌شده» تغییر می‌دهد.
            </p>
          </div>
        </aside>
      </form>
    </div>
  );
};
