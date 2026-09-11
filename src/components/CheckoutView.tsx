import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  MapPin,
  ShieldCheck,
  Truck
} from 'lucide-react';
import {
  CartItem,
  InstallmentPlanConfig,
  InstallmentScheduleItem,
  InstallmentStage,
  Order,
  User,
  UserAddress,
  Vendor
} from '../types';
import { formatNumberFa, formatToman, calculateInstallmentBreakdown } from '../lib/utils';
import { ReceiptImageUploader } from './ReceiptImageUploader';
import { useAuth } from '../context/AuthContext';

interface CheckoutViewProps {
  items: CartItem[];
  user: User;
  onBack: () => void;
  discountAmount: number;
  couponCode?: string;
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

const fallbackInstallmentPlans: InstallmentPlanConfig[] = [
  cashPlan,
  {
    id: 'plan_2stage',
    title: 'اقساط ۲ مرحله‌ای',
    installmentCount: 2,
    interestRatePercent: 0,
    descriptionFa: 'پرداخت در ۲ قسط',
    badgeText: 'اقساط',
    stages: [
      { stageNumber: 1, stageName: 'قسط اول (۵۰٪)', percentage: 50, dueDateDescription: 'امروز', isCurrentStage: true },
      { stageNumber: 2, stageName: 'قسط دوم (۵۰٪)', percentage: 50, dueDateDescription: '۳۰ روز بعد' }
    ]
  },
  {
    id: 'plan_3stage',
    title: 'اقساط ۳ مرحله‌ای',
    installmentCount: 3,
    interestRatePercent: 0,
    descriptionFa: 'پرداخت در ۳ قسط',
    badgeText: 'اقساط',
    stages: [
      { stageNumber: 1, stageName: 'قسط اول (۴۰٪)', percentage: 40, dueDateDescription: 'امروز', isCurrentStage: true },
      { stageNumber: 2, stageName: 'قسط دوم (۳۰٪)', percentage: 30, dueDateDescription: '۳۰ روز بعد' },
      { stageNumber: 3, stageName: 'قسط سوم (۳۰٪)', percentage: 30, dueDateDescription: '۶۰ روز بعد' }
    ]
  },
  {
    id: 'plan_4stage',
    title: 'اقساط ۴ مرحله‌ای',
    installmentCount: 4,
    interestRatePercent: 0,
    descriptionFa: 'پرداخت در ۴ قسط مساوی',
    badgeText: 'اقساط',
    stages: [
      { stageNumber: 1, stageName: 'قسط اول (۲۵٪)', percentage: 25, dueDateDescription: 'امروز', isCurrentStage: true },
      { stageNumber: 2, stageName: 'قسط دوم (۲۵٪)', percentage: 25, dueDateDescription: '۳۰ روز بعد' },
      { stageNumber: 3, stageName: 'قسط سوم (۲۵٪)', percentage: 25, dueDateDescription: '۶۰ روز بعد' },
      { stageNumber: 4, stageName: 'قسط چهارم (۲۵٪)', percentage: 25, dueDateDescription: '۹۰ روز بعد' }
    ]
  }
];

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  items,
  user,
  onBack,
  discountAmount,
  couponCode,
  onOrderSuccess
}) => {
  const [selectedAddressId, setSelectedAddressId] = useState<string>(user.addresses[0]?.id || 'addr_1');
  const [depositTime, setDepositTime] = useState('14:30');
  const [receiptImage, setReceiptImage] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [copiedCard, setCopiedCard] = useState(false);
  // Shipping methods come from the backend's public endpoint; the fee shown is
  // the one the order will actually charge (the server resolves it from the
  // selected method at order time).
  const [shippingMethods, setShippingMethods] = useState<
    { id: string; nameFa: string; carrier?: string; pricingMode: 'free' | 'fixed' | 'recipient_pays'; baseCostToman: number }[]
  >([]);
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const walletBalance = user.wallet?.balanceToman || 0;
  const [useWallet, setUseWallet] = useState(false);
  const { tokens, isAuthenticated } = useAuth();

  // Real installment plans from the backend — they carry the actual
  // interestRatePercent / fixedFeeToman the order will be charged. The UI
  // only ever shows the resulting amounts, never the percent itself.
  const [backendPlans, setBackendPlans] = useState<
    { id: string; slug: string; nameFa: string; installmentCount: number; interestRatePercent: number; fixedFeeToman?: number; descriptionFa?: string }[]
  >([]);
  useEffect(() => {
    fetch('/api/payment-plans')
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) setBackendPlans(res.data);
      })
      .catch(() => {
        // Fallback plans remain in effect until the backend responds.
      });
  }, []);

  const getPlansForItem = useCallback((item: CartItem): InstallmentPlanConfig[] => {
    // Prefer the plan config chosen on the product page (it travels with the
    // cart item and already matches the backend plan id).
    if (item.installmentPlan) return [item.installmentPlan];
    return fallbackInstallmentPlans;
  }, []);

  const getPlanForItem = useCallback((item: CartItem): InstallmentPlanConfig => {
    const localPlans = getPlansForItem(item);
    const chosen = localPlans.find(plan => plan.id === item.selectedInstallmentPlanId);
    if (chosen) {
      // Overlay the backend's pricing fields so displayed totals match what
      // the order will actually charge (percent + flat fee stay hidden —
      // only amounts are rendered anywhere).
      const real = backendPlans.find(p => p.id === item.selectedInstallmentPlanId)
        ?? backendPlans.find(p => p.slug === item.selectedInstallmentPlanId);
      if (real) {
        return { ...chosen, installmentCount: real.installmentCount, interestRatePercent: real.interestRatePercent, fixedFeeToman: real.fixedFeeToman };
      }
      return chosen;
    }
    // No local match: try mapping the backend plan directly onto the item.
    const real = backendPlans.find(p => p.id === item.selectedInstallmentPlanId)
      ?? backendPlans.find(p => p.slug === item.selectedInstallmentPlanId);
    if (real) {
      return {
        id: real.id,
        title: real.nameFa,
        installmentCount: real.installmentCount,
        interestRatePercent: real.interestRatePercent,
        fixedFeeToman: real.fixedFeeToman,
        descriptionFa: real.descriptionFa || '',
        stages: Array.from({ length: real.installmentCount }, (_, i) => ({
          stageNumber: i + 1,
          stageName: i === 0 ? 'پیش‌پرداخت' : `قسط ${i + 1}`,
          percentage: 100 / real.installmentCount,
          dueDateDescription: i === 0 ? 'امروز هنگام ثبت سفارش' : `${i * 30} روز بعد`,
          isCurrentStage: i === 0,
        })),
      };
    }
    return cashPlan;
  }, [backendPlans, getPlansForItem]);

  useEffect(() => {
    fetch('/api/shipping/methods/public')
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          setShippingMethods(res.data);
          setSelectedMethodId((prev) => prev || res.data[0].id);
        }
      })
      .catch(() => {
        // No methods → checkout stays blocked until one is selected.
      });
  }, []);

  const getItemBaseAmount = (item: CartItem): number => {
    const addonsTotal = item.selectedAddons?.reduce((sum, addon) => sum + addon.priceToman, 0)
      || item.addonsTotalPriceToman
      || 0;
    return (item.unitPriceToman + addonsTotal) * item.quantity;
  };

  const itemLines = items.map(item => {
    const plan = getPlanForItem(item);
    const breakdown = calculateInstallmentBreakdown(getItemBaseAmount(item), plan);
    return { item, plan, breakdown };
  });

  const itemsTotal = itemLines.reduce((sum, line) => sum + line.breakdown.baseAmountToman, 0);
  const selectedMethod = shippingMethods.find((m) => m.id === selectedMethodId);
  // The fee shown is the selected method's cost — the exact amount the server
  // will charge when the order is created with this shippingMethodId.
  const shippingFee = selectedMethod ? Number(selectedMethod.baseCostToman) || 0 : 0;
  const basePayable = Math.max(0, itemsTotal + shippingFee - discountAmount);
  const hasInstallmentItems = itemLines.some(line => line.plan.installmentCount > 1);
  const installmentAdvance = itemLines.reduce(
    (sum, line) => sum + line.breakdown.advancePayableTodayToman,
    0
  );
  const installmentCommitment = itemLines.reduce(
    (sum, line) => sum + line.breakdown.totalPayableToman,
    0
  );
  const totalInterest = itemLines.reduce(
    (sum, line) => sum + line.breakdown.interestAmountToman,
    0
  );

  // Wallet credit is optional payment credit; manual top-up and online gateway
  // payments are not offered. Installment orders remain receipt-based.
  const cardPayable = hasInstallmentItems
    ? Math.max(0, installmentAdvance + shippingFee - discountAmount)
    : basePayable;
  const walletApplied = useWallet ? Math.min(walletBalance, cardPayable) : 0;
  const finalPayable = cardPayable - walletApplied;
  const currentAddress: UserAddress = user.addresses.find(address => address.id === selectedAddressId)
    || user.addresses[0]
    || {
      id: 'checkout-address',
      title: 'آدرس تحویل',
      province: '',
      city: '',
      fullAddress: 'آدرس تحویل ثبت نشده است',
      postalCode: ''
    };
  const primaryVendorId = items[0]?.vendorId || '';
  const vendorName = items[0]?.vendorName || 'فروشگاه';
  const vendor: Vendor = {
    id: primaryVendorId,
    slug: primaryVendorId,
    nameFa: vendorName,
    nameEn: 'Store',
    logo: '',
    banner: '',
    descriptionFa: '',
    city: 'تهران',
    verified: true,
    rating: 5,
    gamesCount: 0,
    campaignsCount: 0,
    foundedYear: 1400,
    bankCardInfo: {
      bankName: 'بانک',
      cardNumber: '----',
      shebaNumber: '----',
      accountHolderName: vendorName
    }
  };

  const handleCopyCard = () => {
    navigator.clipboard?.writeText(vendor.bankCardInfo.cardNumber.replace(/-/g, ''));
    setCopiedCard(true);
    setTimeout(() => setCopiedCard(false), 2000);
  };

  const handleSampleReceiptUpload = () => {
    setReceiptImage('https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80');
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

    if (!selectedMethodId) {
      alert('لطفاً روش ارسال را انتخاب کنید.');
      return;
    }

    if (walletApplied < cardPayable && !receiptImage) {
      alert('برای مبلغ باقی‌مانده، آپلود تصویر رسید کارت‌به‌کارت الزامی است.');
      return;
    }

    setIsSubmitting(true);

    try {
      const now = new Date();
      const orderNumber = `ON-${Math.floor(10000 + Math.random() * 90000)}`;
      let installmentSchedule: InstallmentScheduleItem[] | undefined;
      let installmentStages: InstallmentStage[] | undefined;

      if (hasInstallmentItems) {
        const installmentLines = itemLines.filter(line => line.plan.installmentCount > 1);
        installmentSchedule = installmentLines.flatMap(line => line.breakdown.stages.map((stage, index) => ({
          cartItemId: line.item.id,
          installmentNumber: stage.stageNumber,
          title: `${line.item.gameTitleFa} - ${stage.stageName}`,
          amountToman: stage.amountToman,
          status: index === 0 ? 'under_review' as const : 'pending' as const,
          dueDate: new Date(Date.now() + index * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          dueDateFa: stage.dueDateDescription,
          receiptImageUrl: index === 0 ? receiptImage : undefined,
        })));
        installmentStages = installmentLines.flatMap(line => line.breakdown.stages.map((stage, index) => ({
          ...stage,
          cartItemId: line.item.id,
          stageName: `${line.item.gameTitleFa} - ${stage.stageName}`,
          status: index === 0 ? 'under_review' as const : 'pending' as const,
          receiptImageUrl: index === 0 ? receiptImage : undefined,
        })));
      }

      const orderPayload: Order = {
        id: `ord_${Date.now()}`,
        orderNumber,
        userId: user.id,
        user: {
          name: user.displayName,
          phone: user.phone,
          address: currentAddress
        },
        items: items.map(item => ({ ...item })),
        totalItemsPriceToman: itemsTotal,
        sleevesTotalPriceToman: 0,
        discountAmountToman: discountAmount,
        couponCode,
        shippingMethodId: selectedMethodId,
        shippingFeeToman: shippingFee,
        finalPayableToman: finalPayable,
        paymentMethod: walletApplied === cardPayable ? 'wallet' as const : 'card_to_card' as const,
        paymentStatus: 'receipt_uploaded' as const,
        orderStatus: items.some(item => item.isKickstarter) ? 'production' : 'processing',
        installmentSchedule,
        installmentStages,
        ...(walletApplied < cardPayable ? { cardToCardDetails: {
          vendorId: vendor.id,
          vendorName: vendor.nameFa,
          bankName: vendor.bankCardInfo.bankName,
          cardNumber: vendor.bankCardInfo.cardNumber,
          shebaNumber: vendor.bankCardInfo.shebaNumber,
          accountHolder: vendor.bankCardInfo.accountHolderName,
          receiptImageUrl: receiptImage,
          depositTime,
          depositDate: now.toLocaleDateString('fa-IR')
        } } : {}),
        createdAt: now.toISOString(),
        createdAtFa: `امروز - ${depositTime}`,
        notes: orderNotes
      };

      try {
        const response = await fetch('/api/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
          },
          body: JSON.stringify({
            ...orderPayload,
            paymentMethod: walletApplied === cardPayable ? 'wallet' : 'card_to_card',
            items: items.map(item => ({
              productId: item.gameId,
              quantity: item.quantity,
              campaignId: item.campaignId,
              campaignTierId: item.tierId,
              installmentPlanId: item.selectedInstallmentPlanId,
            })),
            addressId: currentAddress.id,
          })
        });
        const result = await response.json();
        onOrderSuccess(response.ok && result.success && result.data ? result.data as Order : orderPayload);
      } catch (error) {
        console.warn('Order API unavailable; using local checkout state.', error);
        onOrderSuccess(orderPayload);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full min-w-0 max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-6 animate-in fade-in">
      <button
        id="checkout-back-btn"
        onClick={onBack}
        className="inline-flex items-center gap-1 text-xs font-bold text-gray-400 hover:text-violet-600 dark:hover:text-violet-400 transition-colors bg-[var(--cs-surface-deep)] px-3 py-1.5 rounded-xl border border-white/5"
      >
        <ChevronRight className="w-4 h-4" />
        <span>بازگشت به سبد خرید</span>
      </button>

      <div>
        <h1 className="text-xl sm:text-2xl font-black text-white">تسویه حساب و نهایی‌سازی سفارش</h1>
        <p className="text-xs text-gray-400 mt-1">
          طرح پرداخت هر محصول از صفحه همان محصول به سبد منتقل شده و در این مرحله فقط نمایش داده می‌شود.
        </p>
      </div>

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="min-w-0 bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-white/10 space-y-3">
            <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>آدرس گیرنده سفارش</span>
            </h3>
            <div className="space-y-2">
              {user.addresses.map(address => (
                <label
                  key={address.id}
                  className={`p-3.5 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                    selectedAddressId === address.id
                      ? 'bg-violet-500/10 border-purple-500/50 text-gray-100'
                      : 'bg-[var(--cs-surface-raised)] border-white/5 text-gray-300 hover:border-white/10'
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
                    <strong className="text-white block font-bold">{address.title || address.recipientName || 'آدرس تحویل'}</strong>
                    <p className="text-gray-300 break-words">{address.fullAddress}</p>
                    <span className="text-[11px] text-gray-400 block font-mono break-words">
                      کد پستی: {address.postalCode} • گیرنده: {address.receiverName || address.recipientName || '-'} ({address.receiverPhone || address.phone || '-'})
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="min-w-0 bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-white/10 space-y-4">
            <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>شرایط پرداخت انتخاب‌شده</span>
            </h3>
            {walletBalance > 0 && !hasInstallmentItems && (
              <label className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200 flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} />
                <span>استفاده از موجودی کیف پول ({formatToman(walletBalance)}) به‌عنوان اعتبار خرید</span>
              </label>
            )}
            <div className="p-3.5 rounded-2xl border border-violet-500/40 bg-violet-500/10 text-xs text-violet-700 dark:text-violet-200 flex items-start gap-2">
              <Check className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
              <span>انتخاب پلن در صفحه محصول انجام شده است؛ در سبد خرید گزینه جداگانه‌ای برای کارت‌به‌کارت یا اقساط وجود ندارد.</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {itemLines.map(line => (
                <div key={line.item.id} className="bg-[var(--cs-surface-raised)] p-3.5 rounded-xl border border-white/10 space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs text-white truncate">{line.item.gameTitleFa}</strong>
                    <span className="text-[10px] text-violet-600 dark:text-violet-400 font-bold shrink-0">{line.plan.title}</span>
                  </div>
                  <p className="text-[10px] text-gray-400">{line.plan.descriptionFa}</p>
                  {line.plan.installmentCount > 1 ? (
                    <div className="space-y-1 border-t border-white/5 pt-2">
                      {line.breakdown.stages.map(stage => (
                        <div key={stage.stageNumber} className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-gray-300 truncate">{stage.stageName}</span>
                          <span className="text-violet-600 dark:text-violet-400 font-mono shrink-0">{formatToman(stage.amountToman)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[10px] text-emerald-400 border-t border-white/5 pt-2">تسویه کامل در همین سفارش</div>
                  )}
                </div>
              ))}
            </div>

            {hasInstallmentItems && (
              <div className="bg-purple-500/5 border border-violet-500/20 rounded-xl p-3 text-xs text-violet-700 dark:text-violet-200 flex items-start gap-2">
                <Calendar className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>برای قسط اول همه محصولات اقساطی، یک رسید کارت‌به‌کارت در بخش زیر ارسال می‌شود و تا تایید مالی هیچ قسطی پرداخت‌شده محسوب نمی‌شود.</span>
              </div>
            )}
          </div>

          {/* Shipping method — fee comes from the backend, same amount the
              order will charge via shippingMethodId. */}
          <div className="bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-white/10 space-y-3">
            <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>روش ارسال</span>
            </h3>
            {shippingMethods.length === 0 ? (
              <p className="text-[11px] text-gray-400">در حال دریافت روش‌های ارسال...</p>
            ) : (
              <div className="space-y-2">
                {shippingMethods.map(method => (
                  <label
                    key={method.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                      selectedMethodId === method.id
                        ? 'bg-violet-500/10 border-purple-500/50 text-gray-100'
                        : 'bg-[var(--cs-surface-raised)] border-white/5 text-gray-300 hover:border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="radio"
                        name="shippingMethod"
                        value={method.id}
                        checked={selectedMethodId === method.id}
                        onChange={() => setSelectedMethodId(method.id)}
                        className="text-violet-600 dark:text-violet-400 focus:ring-violet-500"
                      />
                      <div className="text-xs min-w-0">
                        <strong className="text-white block font-bold">{method.nameFa}</strong>
                        {method.carrier && <span className="text-[10px] text-gray-400 block">{method.carrier}</span>}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-violet-600 dark:text-violet-400 shrink-0">
                      {method.pricingMode === 'free' ? 'رایگان' : method.pricingMode === 'recipient_pays' ? 'پس‌کرایه' : formatToman(Number(method.baseCostToman) || 0)}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Card-to-card with receipt — the only payment method (the backend
              has no wallet module, so a wallet option would be fake). */}
          <div className="bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-white/10 space-y-4">
            <div className="flex items-center gap-2 text-xs text-violet-600 dark:text-violet-400 font-bold">
              <Building2 className="w-4 h-4" />
              <span>{walletApplied === cardPayable && cardPayable > 0 ? 'پرداخت کامل از کیف پول' : `پرداخت کارت‌به‌کارت و ارسال رسید${hasInstallmentItems ? ' قسط اول' : ''}`}</span>
            </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] text-gray-400 block">بانک و نام صاحب حساب:</span>
                  <strong className="text-white text-xs">{vendor.bankCardInfo.bankName} - {vendor.bankCardInfo.accountHolderName}</strong>
                </div>
                <div className="bg-[var(--cs-surface-raised)] p-3 rounded-xl border border-white/5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] text-gray-400 block">شماره کارت مقصد:</span>
                    <strong className="text-violet-600 dark:text-violet-400 font-mono text-xs font-bold block break-all">{vendor.bankCardInfo.cardNumber}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCard}
                    className="p-1.5 bg-white/5 hover:bg-white/10 text-gray-300 rounded text-xs shrink-0"
                    title="کپی شماره کارت"
                  >
                    {copiedCard ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-white/5">
                <div>
                  <label className="text-[10px] text-gray-400 block mb-1">ساعت واریز:</label>
                  <input
                    type="text"
                    value={depositTime}
                    onChange={event => setDepositTime(event.target.value)}
                    placeholder="14:30"
                    className="w-full bg-[var(--cs-surface-raised)] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white text-center outline-none focus:border-violet-500"
                  />
                </div>

                <ReceiptImageUploader
                  receiptImage={receiptImage}
                  onImageChange={image => setReceiptImage(image || '')}
                  onAutoFillTest={handleSampleReceiptUpload}
                  label="تصویر رسید یا اسکرین‌شات واریز (الزامی)"
                />
              </div>
            </div>

          <div className="bg-[var(--cs-surface-deep)] p-4 rounded-2xl border border-white/10 space-y-1.5">
            <label className="text-xs font-bold text-gray-300 block">یادداشت برای بسته‌بندی یا ناشر (اختیاری):</label>
            <textarea
              value={orderNotes}
              onChange={event => setOrderNotes(event.target.value)}
              rows={2}
              placeholder="مثلا: بسته‌بندی ویژه کادویی، درج نام خاص..."
              className="w-full bg-[var(--cs-surface-raised)] border border-white/10 rounded-xl p-2.5 text-xs text-white outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="min-w-0 bg-[var(--cs-surface-deep)] p-4 sm:p-5 rounded-2xl border border-white/10 space-y-4 lg:sticky lg:top-20">
            <h3 className="text-sm font-bold text-white pb-2.5 border-b border-white/5">
              خلاصه فاکتور سفارش ({formatNumberFa(items.length)} قلم)
            </h3>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
              {itemLines.map(line => (
                <div key={line.item.id} className="flex items-center justify-between gap-2 py-1 border-b border-white/5">
                  <div className="flex items-center gap-2 overflow-hidden min-w-0">
                    <span className="w-5 h-5 rounded bg-white/10 text-violet-600 dark:text-violet-400 font-bold flex items-center justify-center text-[10px] shrink-0">{formatNumberFa(line.item.quantity)}×</span>
                    <div className="min-w-0">
                      <span className="text-gray-200 truncate block">{line.item.gameTitleFa}</span>
                      <span className="text-[10px] text-violet-600 dark:text-violet-400 truncate block">{line.plan.title}</span>
                    </div>
                  </div>
                  <span className="text-violet-600 dark:text-violet-400 font-bold shrink-0">{formatToman(line.breakdown.baseAmountToman)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-xs text-gray-400 pt-2 border-t border-white/5">
              <div className="flex justify-between gap-3">
                <span>جمع بازی‌ها و افزودنی‌ها:</span>
                <span className="text-gray-200 font-bold shrink-0">{formatToman(itemsTotal)}</span>
              </div>
              {walletApplied > 0 && (
                <div className="flex justify-between gap-3 text-emerald-400 font-bold">
                  <span>اعتبار کیف پول:</span><span className="shrink-0">- {formatToman(walletApplied)}</span>
                </div>
              )}
              {discountAmount > 0 && (
                <div className="flex justify-between gap-3 text-emerald-400 font-bold">
                  <span>تخفیف کوپن ({couponCode}):</span>
                  <span className="shrink-0">- {formatToman(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <span>هزینه ارسال:</span>
                <span className="shrink-0">{selectedMethod?.pricingMode === 'free' ? <strong className="text-emerald-400">رایگان</strong> : selectedMethod?.pricingMode === 'recipient_pays' ? <strong className="text-amber-400">پس‌کرایه</strong> : formatToman(shippingFee)}</span>
              </div>
              {hasInstallmentItems && totalInterest > 0 && (
                <div className="flex justify-between gap-3 text-violet-600 dark:text-violet-400">
                  <span>هزینهٔ پرداخت اقساطی:</span>
                  <span className="shrink-0">+ {formatToman(totalInterest)}</span>
                </div>
              )}
              <div className="flex justify-between gap-3 text-sm sm:text-base font-black text-white pt-2.5 border-t border-white/10">
                <span>مبلغ قابل پرداخت امروز:</span>
                <span className="text-violet-600 dark:text-violet-400 font-mono text-base sm:text-lg shrink-0">{formatToman(finalPayable)}</span>
              </div>
              {hasInstallmentItems && (
                <div className="bg-violet-500/10 p-2.5 rounded-xl border border-violet-500/20 text-xs text-violet-600 dark:text-violet-300 flex justify-between gap-2 items-center mt-2">
                  <span>مجموع تعهد اقساط:</span>
                  <strong className="text-xs sm:text-sm font-black shrink-0">{formatToman(installmentCommitment)}</strong>
                </div>
              )}
            </div>

            {authRequired && (
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3.5 text-xs text-rose-200 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-rose-400 shrink-0" />
                  برای ثبت سفارش ابتدا وارد حساب خود شوید.
                </p>
                <p className="text-rose-300/80 leading-relaxed">
                  سفارش‌ها به‌صورت واقعی در سیستم ثبت می‌شوند و با ورود/ثبت‌نام (کد تایید پیامکی) می‌توانید ادامه دهید.
                </p>
                <a
                  href="/profile"
                  className="inline-block bg-rose-500 hover:bg-rose-400 text-[color:var(--cs-white)] font-black px-4 py-2 rounded-xl text-xs transition-colors"
                >
                  ورود / ثبت‌نام با کد تایید
                </a>
              </div>
            )}

            <button
              type="submit"
              id="confirm-checkout-btn"
              disabled={isSubmitting || !selectedMethodId || (walletApplied < cardPayable && !receiptImage)}
              className="w-full font-black py-3 px-4 rounded-xl shadow-lg text-xs sm:text-sm transition-transform active:scale-98 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white shadow-violet-600/25"
            >
              {isSubmitting ? (
                <span>در حال صدور فاکتور و ثبت سفارش...</span>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>{hasInstallmentItems ? 'ثبت سفارش و ارسال رسید قسط اول' : 'ثبت سفارش و ارسال رسید'}</span>
                </>
              )}
            </button>

            <p className="text-[10px] text-gray-500 text-center">
              رسید ارسالی پس از بررسی مالی، وضعیت سفارش را به پرداخت‌شده تغییر می‌دهد.
            </p>
          </div>
        </div>
      </form>
    </div>
  );
};
