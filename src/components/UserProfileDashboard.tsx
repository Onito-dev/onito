import React, { useState, useEffect } from 'react';
import {
  Wallet,
  CreditCard,
  Package,
  MapPin,
  User as UserIcon,
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  AlertCircle,
  ShieldCheck,
  ChevronRight,
  Copy,
  Trash2,
  Calendar,
  Sparkles,
  Coins,
  Building2,
  Smartphone,
  Receipt,
  RefreshCw,
  Check,
  ExternalLink,
  DollarSign,
  Eye,
  X,
  Sun,
  Moon,
  Tag
} from 'lucide-react';
import { User, Order, UserAddress, WalletTransaction, Vendor } from '../types';
import { formatToman, formatNumberFa } from '../lib/utils';
import { OrderInstallmentsModal } from './OrderInstallmentsModal';
import { OrderShipments } from './OrderShipments';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useWallet } from '../lib/wallet';
import { canPayOrder, isCustomerOrderVisible } from '../lib/customer-orders';

interface UserProfileDashboardProps {
  user: User;
  appearance?: 'default' | 'preview';
  orders: Order[];
  /** Vendor catalog — used to resolve the publisher's bank card for payments. */
  vendors?: Vendor[];
  onUpdateUser: (updatedUser: User) => void;
  /**
   * Sends a receipt to the server. Resolves with the backend's own verdict —
   * the installment modal must never mark a stage under review locally, because
   * that receipt is what "disappears" on the next refresh.
   */
  onUploadReceipt?: (orderId: string, receiptData: { imageUrl: string; stageNumber?: number; trackingCode?: string; amountToman?: number; notes?: string }) => Promise<{ ok: boolean; message: string }>;
  onViewOrderDetails?: (orderId: string) => void;
  onNavigateHome?: () => void;
  initialTab?: 'wallet' | 'installments' | 'orders' | 'addresses' | 'settings';
}

export const UserProfileDashboard: React.FC<UserProfileDashboardProps> = ({
  user,
  appearance = 'default',
  orders: allOrders,
  vendors,
  onUpdateUser,
  onUploadReceipt,
  onViewOrderDetails,
  onNavigateHome,
  initialTab = 'wallet'
}) => {
  const orders = allOrders.filter(isCustomerOrderVisible);
  const [activeSubTab, setActiveSubTab] = useState<'wallet' | 'installments' | 'orders' | 'addresses' | 'settings'>(initialTab);
  const { mode, setMode } = useTheme();
  const {
    tokens,
    user: authUser,
    addAddress,
    deleteAddress,
    setDefaultAddress,
    refreshAddresses,
    updateProfile,
  } = useAuth();

  // Dedicated Order Installment Payment Modal state
  const [selectedOrderForInstallments, setSelectedOrderForInstallments] = useState<Order | null>(null);

  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // Add Address Modal state
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [addressSaving, setAddressSaving] = useState(false);
  const [addressSaveError, setAddressSaveError] = useState<string | null>(null);
  // A recipient (invoice/parcel) name defaults to the customer's REAL name when
  // we know it — never to the display name, which is a nickname.
  const [newRecipientName, setNewRecipientName] = useState(user.fullName || user.displayName);
  const [newPhone, setNewPhone] = useState(user.phone);
  const [newProvince, setNewProvince] = useState('تهران');
  const [newCity, setNewCity] = useState('تهران');
  const [newFullAddress, setNewFullAddress] = useState('');
  const [newPostalCode, setNewPostalCode] = useState('');

  // Sync recipient name and phone once user credentials load
  useEffect(() => {
    if (user.fullName || user.displayName) {
      setNewRecipientName((prev) => prev || user.fullName || user.displayName || '');
    }
    if (user.phone) {
      setNewPhone((prev) => prev || user.phone || '');
    }
  }, [user.fullName, user.displayName, user.phone]);

  // Refresh addresses from backend on mount so customer panel always has the latest persisted data
  useEffect(() => {
    if (tokens?.accessToken) {
      void refreshAddresses().then((fresh) => {
        if (fresh && fresh.length > 0) {
          onUpdateUser({ ...user, addresses: fresh });
        }
      });
    }
  }, [tokens?.accessToken]);

  // Toast / Copy notification
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Profile Edit State — only the fields the ACCOUNT owns. The phone is shown
  // read-only (it is the login identity the account, and its imported orders,
  // are found by), and the invoice/parcel name is not here at all: it belongs to
  // each address and order (`recipientName`).
  const [displayName, setDisplayName] = useState(user.displayName);
  const [fullName, setFullName] = useState(user.fullName || '');
  const [email, setEmail] = useState(user.email || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState(false);

  // The wallet shown here is the BACKEND wallet (balance + ledger). It used to
  // be invented locally (a fake 1,850,000 balance with locked amounts) while
  // checkout — which reads the real balance — refused to spend it.
  const { wallet: liveWallet, loading: walletLoading, refresh: refreshWallet } = useWallet();
  const wallet = user.wallet || {
    balanceToman: liveWallet.balanceToman,
    blockedBalanceToman: liveWallet.blockedToman,
    cashbackEarnedToman: liveWallet.cashbackToman,
    totalSpentToman: 0,
    transactions: liveWallet.transactions
  };

  // Collect all installments from user orders (support both installmentStages and installmentSchedule)
  const allInstallments = orders.filter(canPayOrder).flatMap(order => {
    const rawStages = order.installmentStages || (order.installmentSchedule ? order.installmentSchedule.map(s => ({
      stageNumber: s.installmentNumber,
      stageName: s.title,
      amountToman: s.amountToman,
      dueDateDescription: s.dueDateFa,
      status: s.status,
      paidDate: s.paidDate,
      trackingCode: s.trackingCode,
      receiptImageUrl: s.receiptImageUrl
    })) : []);

    if (!rawStages || rawStages.length === 0) return [];

    return rawStages.map(stage => ({
      order,
      stage: {
        stageNumber: stage.stageNumber,
        stageName: stage.stageName,
        amountToman: stage.amountToman,
        dueDateDescription: stage.dueDateDescription,
        status: stage.status,
        paidDate: stage.paidDate,
        trackingCode: stage.trackingCode,
        receiptImageUrl: stage.receiptImageUrl
      },
      orderId: order.id,
      orderNumber: order.orderNumber,
      campaignTitle: order.items[0]?.gameTitleFa || order.items[0]?.titleFa || 'سفارش بردگیم',
      campaignHero: order.items[0]?.coverImage || order.items[0]?.campaignHero || order.items[0]?.image || ''
    }));
  });

  const pendingInstallments = allInstallments.filter(item => item.stage.status === 'pending');
  const underReviewInstallments = allInstallments.filter(item => item.stage.status === 'under_review' || item.stage.status === 'pending_review');
  const totalPendingInstallmentsAmount = pendingInstallments.reduce((sum, item) => sum + item.stage.amountToman, 0);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedText(label);
    setTimeout(() => setCopiedText(null), 2000);
  };

  // Customer wallet credits come only from super-admin actions or cashback.
  // Wallet balance may be used for purchases when the backend supports it;
  // customers cannot submit manual wallet deposits.

  // Add Address Handler
  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecipientName.trim()) {
      setAddressSaveError('نام تحویل‌گیرنده را وارد کنید.');
      return;
    }
    if (!newPhone.trim()) {
      setAddressSaveError('شماره تلفن تحویل‌گیرنده را وارد کنید.');
      return;
    }
    if (!newProvince.trim() || !newCity.trim()) {
      setAddressSaveError('استان و شهر را مشخص کنید.');
      return;
    }
    if (!newFullAddress.trim()) {
      setAddressSaveError('نشانی کامل پستی را وارد کنید.');
      return;
    }
    if (!newPostalCode.trim()) {
      setAddressSaveError('کد پستی ۱۰ رقمی را وارد کنید.');
      return;
    }
    if (!tokens?.accessToken) {
      setAddressSaveError('برای ثبت آدرس ابتدا وارد حساب خود شوید.');
      return;
    }

    setAddressSaving(true);
    setAddressSaveError(null);
    try {
      const isFirst = (user.addresses || []).length === 0;
      const created = await addAddress({
        title: 'آدرس تحویل',
        recipientName: newRecipientName.trim(),
        phone: newPhone.trim(),
        province: newProvince.trim(),
        city: newCity.trim(),
        fullAddress: newFullAddress.trim(),
        postalCode: newPostalCode.trim(),
        isDefault: isFirst,
      });

      const fresh = await refreshAddresses();
      const updated = fresh.length > 0 ? fresh : [...(user.addresses || []), created];
      onUpdateUser({ ...user, addresses: updated });

      setIsAddressModalOpen(false);
      setNewFullAddress('');
      setNewPostalCode('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ثبت آدرس ناموفق بود.';
      setAddressSaveError(msg);
      alert(msg);
    } finally {
      setAddressSaving(false);
    }
  };

  // Delete Address
  const handleDeleteAddress = async (addrId: string) => {
    if (!tokens?.accessToken) return;
    try {
      await deleteAddress(addrId);
      const fresh = await refreshAddresses();
      onUpdateUser({
        ...user,
        addresses: fresh,
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'حذف آدرس ناموفق بود.');
    }
  };

  // Set Default Address
  const handleSetDefaultAddress = async (addrId: string) => {
    if (!tokens?.accessToken) return;
    try {
      await setDefaultAddress(addrId);
      const fresh = await refreshAddresses();
      onUpdateUser({
        ...user,
        addresses: fresh,
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'تغییر آدرس پیش‌فرض ناموفق بود.');
    }
  };

  // Save Profile Details
  //
  // This used to write into local React state only (`onUpdateUser`), so every
  // edit silently vanished on reload. It now persists through PATCH /api/v1/me
  // and the answer refreshes the signed-in user.
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        fullName: fullName.trim(),
        email: email.trim()
      });
      setProfileSavedMsg(true);
      setTimeout(() => setProfileSavedMsg(false), 3000);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'ذخیره تغییرات ناموفق بود');
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <div data-store-page="UserProfileDashboard" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">

      {/* Top Profile Header Card */}
      <div data-store-ui="page-header" className="min-w-0 bg-gradient-to-br from-[var(--cs-surface)] via-[var(--cs-surface-raised)] to-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-4 sm:p-8 shadow-2xl relative overflow-hidden">
        <div data-store-ui="decoration" className="absolute top-0 right-0 w-96 h-96 bg-purple-500/5 rounded-full blur-3xl pointer-events-none" />
        <div data-store-ui="decoration" className="absolute bottom-0 left-0 w-80 h-80 bg-green-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div data-store-ui="profile-identity" className="flex flex-wrap items-center gap-4 sm:gap-6 min-w-0">
            <div data-store-ui="avatar" className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-violet-600 to-purple-500 text-white flex items-center justify-center font-black text-2xl sm:text-3xl shadow-xl shadow-violet-600/30">
              {user.displayName.charAt(0)}
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">{user.displayName}</h1>
                <span data-store-ui="legacy-badge" className="bg-violet-500/15 text-violet-600 dark:text-violet-400 border border-violet-500/30 text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-violet-600 dark:text-violet-400" />
                  <span>کاربر طلایی Onito</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--cs-text-muted)] font-mono">
                <span>{user.phone}</span>
                <span>•</span>
                {appearance !== 'preview' && <><span>شناسه کاربر: #{user.id?.slice(-6)}</span><span>•</span></>}
                {/* Real value only — a fabricated join date is worse than none. */}
                {user.createdAt ? <span>عضویت: {Number.isNaN(new Date(user.createdAt).getTime()) ? user.createdAt : new Date(user.createdAt).toLocaleDateString('fa-IR')}</span> : null}
              </div>
            </div>
          </div>

          {/* Quick Wallet CTA in Header */}
          {appearance !== 'preview' && <div className="flex flex-wrap items-center gap-3 max-w-full">
            <div className="bg-[var(--cs-surface-deep)] px-4 py-2.5 rounded-2xl border border-[var(--cs-border-subtle)] flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] text-[var(--cs-text-muted)] block">موجودی قابل استفاده:</span>
                <strong className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">
                  {formatToman(wallet.balanceToman)}
                </strong>
              </div>
            </div>
            <button
              onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
              className="p-2.5 rounded-2xl bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] hover:border-purple-500/50 transition-all flex items-center gap-2 text-xs font-bold"
              title={mode === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
            >
              {mode === 'dark' ? <Sun className="w-4 h-4 text-amber-600 dark:text-amber-400" /> : <Moon className="w-4 h-4 text-purple-600 dark:text-purple-400" />}
              <span className="hidden sm:inline">{mode === 'dark' ? 'حالت روشن' : 'حالت تاریک'}</span>
            </button>
          </div>}
        </div>

        {/* Dashboard 4 Summary Cards */}
        {appearance !== 'preview' && <div data-store-ui="account-stats" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-8 pt-6 border-t border-[var(--cs-border-subtle)]">
          <div role="button" tabIndex={0} aria-pressed={activeSubTab === 'wallet'} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActiveSubTab('wallet');}}}
            onClick={()=>setActiveSubTab('wallet')}
            className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
              activeSubTab === 'wallet' ? 'bg-violet-500/10 border-purple-500/50' : 'bg-[var(--cs-surface-deep)] border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-[var(--cs-text-muted)]">موجودی کیف پول</span>
              <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="text-sm sm:text-base font-black text-[var(--cs-text)] font-mono">
              {formatToman(wallet.balanceToman)}
            </div>
          </div>

          <div role="button" tabIndex={0} aria-pressed={activeSubTab === 'installments'} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActiveSubTab('installments');}}}
            onClick={()=>setActiveSubTab('installments')}
            className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
              activeSubTab === 'installments' ? 'bg-violet-500/10 border-purple-500/50' : 'bg-[var(--cs-surface-deep)] border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-[var(--cs-text-muted)]">اقساط در انتظار</span>
              <CreditCard className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            </div>
            <div className="text-sm sm:text-base font-black text-violet-600 dark:text-violet-400 font-mono">
              {pendingInstallments.length} قسط ({formatToman(totalPendingInstallmentsAmount)})
            </div>
          </div>

          <div role="button" tabIndex={0} aria-pressed={activeSubTab === 'orders'} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActiveSubTab('orders');}}}
            onClick={()=>setActiveSubTab('orders')}
            className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
              activeSubTab === 'orders' ? 'bg-violet-500/10 border-purple-500/50' : 'bg-[var(--cs-surface-deep)] border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-[var(--cs-text-muted)]">کل سفارش‌ها</span>
              <Package className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            </div>
            <div className="text-sm sm:text-base font-black text-[var(--cs-text)] font-mono">
              {formatNumberFa(orders.length)} سفارش
            </div>
          </div>

          <div role="button" tabIndex={0} aria-pressed={activeSubTab === 'wallet'} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActiveSubTab('wallet');}}}
            onClick={()=>setActiveSubTab('wallet')}
            className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
              activeSubTab === 'wallet' ? 'bg-violet-500/10 border-purple-500/50' : 'bg-[var(--cs-surface-deep)] border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-[var(--cs-text-muted)]">پاداش و کش‌بک</span>
              <Sparkles className="w-4 h-4 text-green-600 dark:text-green-400" />
            </div>
            <div className="text-sm sm:text-base font-black text-green-600 dark:text-green-400 font-mono">
              {formatToman(wallet.cashbackEarnedToman)}
            </div>
          </div>
        </div>}
      </div>

      {/* Main Navigation Bar for User Panel */}
      <div data-store-ui="tabs" aria-label="بخش‌های حساب کاربری" className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-[var(--cs-border-subtle)]">
        <button
          id="panel-tab-wallet"
          aria-pressed={activeSubTab === 'wallet'}
          onClick={() => setActiveSubTab('wallet')}
          className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shrink-0 ${
            activeSubTab === 'wallet'
              ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-600/25'
              : 'bg-[var(--cs-surface)] text-[var(--cs-text-secondary)] hover:text-[var(--cs-text)] border border-[var(--cs-border-subtle)]'
          }`}
        >
          <Wallet className="w-4 h-4" />
          <span>کیف پول من</span>
        </button>

        <button
          id="panel-tab-installments"
          aria-pressed={activeSubTab === 'installments'}
          onClick={() => setActiveSubTab('installments')}
          className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shrink-0 relative ${
            activeSubTab === 'installments'
              ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-600/25'
              : 'bg-[var(--cs-surface)] text-[var(--cs-text-secondary)] hover:text-[var(--cs-text)] border border-[var(--cs-border-subtle)]'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>اقساط من</span>
          {pendingInstallments.length > 0 && (
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
              activeSubTab === 'installments' ? 'bg-white/20 text-white' : 'bg-gradient-to-r from-violet-600 to-purple-600 text-white'
            }`}>
              {pendingInstallments.length}
            </span>
          )}
        </button>

        <button
          id="panel-tab-orders"
          aria-pressed={activeSubTab === 'orders'}
          onClick={() => setActiveSubTab('orders')}
          className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shrink-0 ${
            activeSubTab === 'orders'
              ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-600/25'
              : 'bg-[var(--cs-surface)] text-[var(--cs-text-secondary)] hover:text-[var(--cs-text)] border border-[var(--cs-border-subtle)]'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>سفارشات و پیش‌خریدها</span>
        </button>

        <button
          id="panel-tab-addresses"
          aria-pressed={activeSubTab === 'addresses'}
          onClick={() => setActiveSubTab('addresses')}
          className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shrink-0 ${
            activeSubTab === 'addresses'
              ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-600/25'
              : 'bg-[var(--cs-surface)] text-[var(--cs-text-secondary)] hover:text-[var(--cs-text)] border border-[var(--cs-border-subtle)]'
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>آدرس‌های پستی</span>
        </button>

        <button
          id="panel-tab-settings"
          aria-pressed={activeSubTab === 'settings'}
          onClick={() => setActiveSubTab('settings')}
          className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 shrink-0 ${
            activeSubTab === 'settings'
              ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-600/25'
              : 'bg-[var(--cs-surface)] text-[var(--cs-text-secondary)] hover:text-[var(--cs-text)] border border-[var(--cs-border-subtle)]'
          }`}
        >
          <UserIcon className="w-4 h-4" />
          <span>اطلاعات حساب</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* SECTION 1: WALLET TAB (کیف پول) */}
      {/* ============================================================ */}
      {activeSubTab === 'wallet' && (
        <div className="space-y-8 animate-in fade-in">

          {/* Main Wallet Cards Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Deluxe Digital Wallet Card */}
            {appearance === 'preview' ? <section data-store-ui="wallet-summary" className="lg:col-span-2">
              <div><span>موجودی قابل استفاده</span><strong>{formatToman(wallet.balanceToman)}</strong><p>برای تسویهٔ خرید یا پرداخت قسط اول سفارش جدید استفاده کنید.</p></div>
              <button id="wallet-refresh-btn" type="button" onClick={()=>void refreshWallet()} disabled={walletLoading}><RefreshCw size={16} className={walletLoading ? 'animate-spin' : ''}/>{walletLoading ? 'در حال دریافت…' : 'به‌روزرسانی'}</button>
            </section> : <div className="lg:col-span-2 bg-gradient-to-br from-violet-700 via-purple-700 to-purple-900 rounded-3xl p-6 sm:p-8 text-white shadow-2xl shadow-violet-600/25 relative overflow-hidden flex flex-col justify-between min-h-[220px]">
              <div className="absolute top-0 left-0 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute -bottom-10 -right-10 w-48 h-48 bg-black/10 rounded-full blur-xl pointer-events-none" />

              <div className="flex flex-wrap items-center justify-between gap-2 relative z-10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-white/20 text-white flex items-center justify-center font-black">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <span className="font-black text-sm">کیف پول دیجیتال Onito</span>
                </div>
                <span className="bg-white/20 text-white text-xs font-bold px-3 py-1 rounded-full backdrop-blur-sm">
                  عضو رسمی
                </span>
              </div>

              <div className="my-6 relative z-10">
                <span className="text-xs font-bold text-white/80 block mb-1">موجودی قابل استفاده:</span>
                <div className="text-3xl sm:text-4xl font-black tracking-tight font-mono">
                  {formatToman(wallet.balanceToman)}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/15 relative z-10">
                <div className="text-xs text-white/90 font-bold">
                  <span>دارنده: {user.displayName}</span>
                  <span className="mx-2">•</span>
                  <span className="font-mono">{user.phone}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    id="wallet-refresh-btn"
                    onClick={() => void refreshWallet()}
                    disabled={walletLoading}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-white/15 hover:bg-white/25 disabled:opacity-60 text-white px-3 py-1.5 rounded-xl transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${walletLoading ? 'animate-spin' : ''}`} />
                    <span>به‌روزرسانی موجودی</span>
                  </button>
                </div>
              </div>
            </div>}

            {/* Wallet Quick Stats & Benefits */}
            <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span>مزایای پرداخت با کیف پول</span>
                </h3>

                <ul className="text-xs text-[var(--cs-text-secondary)] space-y-2 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>تسویهٔ کامل سفارش‌های نقدی، در صورت کافی بودن موجودی</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>پرداخت قسط اول سفارش‌های اقساطی — بقیهٔ اقساط فقط کارت‌به‌کارت</span>
                  </li>
                  {/* The default rate is only the fallback now: a product may carry its
                      own override, so the wallet never hides the subject just because
                      the store-wide default is off. */}
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      {liveWallet.cashbackPolicy.isActive && liveWallet.cashbackPolicy.ratePercent > 0
                        ? `کشبک نقدی ٪${formatNumberFa(liveWallet.cashbackPolicy.ratePercent)} روی هر پرداخت تأییدشده`
                        : 'کشبک نقدی روی هر پرداخت تأییدشده'}
                    </span>
                  </li>
                </ul>

                <p className="text-[11px] text-amber-700 dark:text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5 leading-relaxed">
                  شارژ کیف پول فقط توسط مدیر مالی یا کش‌بک سیستم انجام می‌شود.
                </p>
              </div>

              <div className="bg-[var(--cs-surface-raised)] p-3.5 rounded-2xl border border-[var(--cs-border-subtle)] flex items-center justify-between text-xs">
                <span className="text-[var(--cs-text-muted)]">مجموع کش‌بک‌های دریافتی:</span>
                <span className="text-green-600 dark:text-green-400 font-bold font-mono">{formatToman(wallet.cashbackEarnedToman)}</span>
              </div>
            </div>

          </div>

          {/* Wallet Transaction History Table */}
          <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--cs-text)] flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span>تاریخچه و گردش تراکنش‌های کیف پول</span>
                </h3>
                <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">ریز افزایش موجودی، پرداخت سفارش‌ها و پاداش‌های ثبت‌شده</p>
              </div>
            </div>

            {(!wallet.transactions || wallet.transactions.length === 0) ? (
              <div className="text-center py-10 space-y-3">
                <Receipt className="w-12 h-12 text-[var(--cs-text-muted)] mx-auto" />
                <p className="text-sm text-[var(--cs-text-muted)]">هنوز هیچ تراکنشی در کیف پول شما ثبت نشده است.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {wallet.transactions.map((tx) => {
                  const isPositive = tx.type === 'deposit' || tx.type === 'cashback' || tx.type === 'refund';
                  const isUnderReview = tx.status === 'under_review' || tx.status === 'pending';
                  const isRejected = tx.status === 'rejected';

                  return (
                    <div
                      key={tx.id}
                      className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isUnderReview
                          ? 'bg-[var(--cs-surface-raised)] border-green-500/30'
                          : isRejected
                          ? 'bg-[var(--cs-surface-raised)] border-rose-500/30'
                          : 'bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isUnderReview
                            ? 'bg-green-500/15 text-green-600 dark:text-green-400'
                            : isRejected
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : isPositive
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        }`}>
                          {isUnderReview ? (
                            <Clock className="w-5 h-5 animate-pulse" />
                          ) : isPositive ? (
                            <ArrowDownLeft className="w-5 h-5" />
                          ) : (
                            <ArrowUpRight className="w-5 h-5" />
                          )}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-xs sm:text-sm text-[var(--cs-text)] font-bold">{tx.titleFa}</strong>

                            {isUnderReview ? (
                              <span className="text-[10px] bg-green-500/15 text-green-600 dark:text-green-400 border border-green-500/30 px-2 py-0.5 rounded-md font-bold flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>در انتظار تایید ادمین</span>
                              </span>
                            ) : isRejected ? (
                              <span className="text-[10px] bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 px-2 py-0.5 rounded-md font-bold">
                                فیش رد شد
                              </span>
                            ) : (
                              <span className="text-[10px] bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-md font-bold">
                                تایید شده
                              </span>
                            )}

                            {tx.receiptImageUrl && (
                              <button
                                onClick={() => setPreviewReceiptUrl(tx.receiptImageUrl || null)}
                                className="text-[10px] text-violet-600 dark:text-violet-400 hover:text-violet-600 dark:hover:text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-md flex items-center gap-1 font-bold"
                              >
                                <Eye className="w-3 h-3" />
                                <span>مشاهده فیش</span>
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--cs-text-muted)] mt-0.5">{tx.descriptionFa}</p>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 border-[var(--cs-border-subtle)] pt-2 sm:pt-0 gap-1">
                        <span className={`text-sm sm:text-base font-black font-mono ${
                          isUnderReview
                            ? 'text-green-600 dark:text-green-400'
                            : isPositive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}>
                          {isPositive ? '+' : '-'}{formatToman(tx.amountToman)}
                        </span>
                        <div className="flex items-center gap-2 text-[10px] text-[var(--cs-text-muted)] font-mono">
                          <span>{tx.dateFa}</span>
                          <span>•</span>
                          <span>پیگیری: {tx.trackingCode}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          </div>

        </div>
      )}

      {/* ============================================================ */}
      {/* SECTION 2: INSTALLMENTS TAB (اقساط من) */}
      {/* ============================================================ */}
      {activeSubTab === 'installments' && (
        <div className="space-y-8 animate-in fade-in">

          <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--cs-text)] flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span>مدیریت و پرداخت اقساط پروژه‌ها</span>
                </h3>
                <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">
                  اقساط بر اساس مراحل تولید زمان‌بندی شده‌اند؛ پس از ارسال فیش، پرداخت تا تأیید قفل می‌شود.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {underReviewInstallments.length > 0 && (
                  <div className="bg-green-500/10 border border-green-500/20 px-3.5 py-1.5 rounded-2xl text-xs font-bold text-green-600 dark:text-green-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 animate-pulse" />
                    <span>{underReviewInstallments.length} قسط در انتظار تایید</span>
                  </div>
                )}
                {pendingInstallments.length > 0 && (
                  <div className="bg-violet-500/10 border border-violet-500/20 px-3.5 py-1.5 rounded-2xl text-xs font-bold text-violet-600 dark:text-violet-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{pendingInstallments.length} قسط سررسید شده</span>
                  </div>
                )}
              </div>
            </div>

            {allInstallments.length === 0 ? (
              <div className="text-center py-12 space-y-4">
                <CreditCard className="w-12 h-12 text-[var(--cs-text-muted)] mx-auto" />
                <h4 className="text-sm font-bold text-[var(--cs-text)]">شما هیچ قسط فعالی ندارید</h4>
                <p className="text-xs text-[var(--cs-text-muted)] max-w-sm mx-auto">
                  با پیش‌خرید و انتخاب طرح اقساط، مراحل پرداخت اینجا نمایش داده می‌شود.
                </p>
                {onNavigateHome && (
                  <button data-store-ui="primary"
                    onClick={onNavigateHome}
                    className="bg-violet-600 hover:bg-gradient-to-r from-violet-600 to-purple-600 text-white font-bold px-4 py-2 rounded-xl text-xs transition-colors"
                  >
                    مشاهده کمپین‌های کیک‌استارتر
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {allInstallments.map((item, idx) => {
                  const isPaid = item.stage.status === 'paid';
                  const isUnderReview = item.stage.status === 'under_review' || item.stage.status === 'pending_review';
                  return (
                    <div
                      key={`${item.orderId}_${item.stage.stageNumber}_${idx}`}
                      className={`p-5 rounded-3xl border transition-all ${
                        isPaid
                          ? 'bg-[var(--cs-surface)] border-[var(--cs-border-subtle)] opacity-80'
                          : isUnderReview
                          ? 'bg-[var(--cs-surface-raised)] border-green-500/40 shadow-lg'
                          : 'bg-[var(--cs-surface-raised)] border-violet-500/30 shadow-lg'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">

                        {/* Game Title & Stage Details */}
                        <div className="flex items-start gap-3.5">
                          {item.campaignHero ? (
                            <img
                              src={item.campaignHero}
                              alt={item.campaignTitle}
                              className="w-16 h-16 rounded-2xl object-cover border border-[var(--cs-border-subtle)] shrink-0"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-2xl bg-[var(--cs-surface-high)] text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                              <CreditCard className="w-7 h-7" />
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-bold text-[var(--cs-text)]">{item.campaignTitle}</h4>
                              <span className="text-[10px] text-[var(--cs-text-muted)] font-mono">سفارش #{item.orderNumber}</span>
                            </div>

                            <p className="text-xs text-violet-600 dark:text-violet-300 font-bold">
                              {item.stage.stageName}
                            </p>

                            <div className="flex items-center gap-3 text-[11px] text-[var(--cs-text-muted)]">
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-[var(--cs-text-muted)]" />
                                <span>موعد سررسید: {item.stage.dueDateDescription || 'زمان ثبت سفارش'}</span>
                              </span>

                              {item.stage.trackingCode && (
                                <span className="text-[10px] font-mono text-[var(--cs-text-muted)]">
                                  کد فیش: {item.stage.trackingCode}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Amount & Payment Actions */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between lg:justify-end gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-[var(--cs-border-subtle)]">
                          <div className="text-right sm:text-left">
                            <span className="text-[10px] text-[var(--cs-text-muted)] block">مبلغ این قسط:</span>
                            <span className="text-base sm:text-lg font-black text-[var(--cs-text)] font-mono">
                              {formatToman(item.stage.amountToman)}
                            </span>
                          </div>

                          {isPaid ? (
                            <div className="flex items-center gap-1.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 px-3.5 py-2 rounded-2xl text-xs font-bold">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>تسویه و پرداخت شده</span>
                            </div>
                          ) : isUnderReview ? (
                            <div className="flex items-center gap-2 bg-green-500/15 text-green-600 dark:text-green-400 border border-green-500/30 px-3.5 py-2 rounded-2xl text-xs font-bold">
                              <Clock className="w-4 h-4 animate-pulse" />
                              <span>فیش ارسال شده (در انتظار تایید حسابداری)</span>
                              {item.stage.receiptImageUrl && (
                                <button
                                  onClick={() => setPreviewReceiptUrl(item.stage.receiptImageUrl || null)}
                                  className="text-[10px] bg-green-500/20 hover:bg-green-500/30 text-[var(--cs-text)] px-2 py-0.5 rounded-lg mr-1"
                                >
                                  مشاهده فیش
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                              {/* Direct Card to Card Button */}
                              <button data-store-ui="primary"
                                onClick={() => setSelectedOrderForInstallments(item.order)}
                                className="bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-black px-3.5 py-2 rounded-2xl text-xs flex items-center gap-1.5 shadow-md shadow-violet-600/25 transition-transform active:scale-95"
                              >
                                <CreditCard className="w-3.5 h-3.5 text-black" />
                                <span>واریز کارت به کارت مستقیم</span>
                              </button>

                            </div>
                          )}

                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          </div>

        </div>
      )}

      {/* ============================================================ */}
      {/* SECTION 3: ORDERS TAB (سفارشات من) */}
      {/* ============================================================ */}
      {activeSubTab === 'orders' && (
        <div className="space-y-6 animate-in fade-in">
          <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-[var(--cs-border-subtle)] pb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--cs-text)] flex items-center gap-2">
                  <Package className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span>لیست سفارشات و پیش‌خریدهای ثبت‌شده</span>
                </h3>
                <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">مشاهده فاکتور، فیش‌های بانکی و وضعیت تایید ناشر</p>
              </div>
              <span className="text-xs text-[var(--cs-text-muted)] font-mono">
                {formatNumberFa(orders.length)} سفارش
              </span>
            </div>

            {orders.length === 0 ? (
              <div className="text-center py-12 space-y-3">
                <Package className="w-12 h-12 text-[var(--cs-text-muted)] mx-auto" />
                <p className="text-sm text-[var(--cs-text-muted)]">شما هنوز سفارشی ثبت نکرده‌اید.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => {
                  const isInstallmentOrder = order.paymentMethod === 'installments' || (order.installmentStages && order.installmentStages.length > 0) || (order.installmentSchedule && order.installmentSchedule.length > 0);
                  const payableAmount = order.finalPayableToman || order.totalAmountToman || 0;
                  // The installments that actually belong to THIS order. A cash order
                  // carries none (the mapper omits `installmentStages` entirely), yet
                  // the payment button used to render for every order alike — inviting
                  // the customer to pay installments that do not exist.
                  const orderInstallments = allInstallments.filter(item => item.orderId === order.id);
                  const hasPayableInstallment = orderInstallments.some(item => item.stage.status === 'pending');
                  const nextPendingInstallment = orderInstallments.find(item => item.stage.status === 'pending');

                  return (
                    <div
                      key={order.id}
                      className="bg-[var(--cs-surface-raised)] p-5 rounded-3xl border border-[var(--cs-border-subtle)] space-y-4 hover:border-[var(--cs-border-medium)] transition-all"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                          <span className="font-bold text-[var(--cs-text)]">سفارش #{order.orderNumber}</span>
                          <span className="text-[var(--cs-text-muted)] font-mono">{order.createdAtFa}</span>
                          {isInstallmentOrder && (
                            <span className="bg-violet-500/20 text-violet-600 dark:text-violet-300 border border-violet-500/30 px-2.5 py-0.5 rounded-full text-[10px] font-bold">
                              پرداخت اقساطی
                            </span>
                          )}
                          {nextPendingInstallment && (
                            <span className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-2.5 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              <span>موعد قسط بعدی: {nextPendingInstallment.stage.dueDateDescription || 'مشخص‌نشده'}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                            order.status === 'receipt_approved' || order.status === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : order.status === 'pending_receipt'
                              ? 'bg-green-500/15 text-green-600 dark:text-green-400 border border-green-500/30'
                              : 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30'
                          }`}>
                            {order.status === 'receipt_approved' ? 'تایید شده توسط ناشر' :
                             order.status === 'pending_receipt' ? 'در انتظار واریز فیش' :
                             order.status === 'receipt_uploaded' ? 'در حال بررسی فیش' : 'تکمیل شده'}
                          </span>

                          <span className="text-violet-600 dark:text-violet-400 font-bold font-mono text-xs sm:text-sm">
                            {formatToman(payableAmount)}
                          </span>
                        </div>
                      </div>

                      {/* Order Items */}
                      <OrderShipments shipments={order.shipments} />

                      <div className="space-y-2">
                        {order.items.map((item, i) => (
                          <div key={i} className="flex items-center justify-between text-xs text-[var(--cs-text-secondary)]">
                            <div className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-violet-500 shrink-0" />
                              <span className="font-bold text-[var(--cs-text)]">{item.gameTitleFa || item.titleFa}</span>
                              <span className="text-[var(--cs-text-muted)] font-mono">({formatNumberFa(item.quantity)} عدد)</span>
                            </div>
                            <span className="font-mono text-[var(--cs-text-muted)]">{formatToman(item.unitPriceToman * item.quantity)}</span>
                          </div>
                        ))}
                      </div>

                      {/* Footer Info & Action Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--cs-border-subtle)] text-[11px] text-[var(--cs-text-muted)]">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <div>
                            <span>روش پرداخت: </span>
                            <strong className="text-[var(--cs-text-secondary)]">
                              {order.paymentMethod === 'installments'
                                ? 'اقساط مستقیم به حساب فروشنده'
                                : (order.paymentMethod === 'wallet'
                                    ? 'کیف پول دیجیتال Onito'
                                    : 'کارت به کارت مستقیم به حساب ناشر')}
                            </strong>
                          </div>

                          {/* The product discount this order was sold with, read
                              from its own snapshot — never the live catalog, so
                              an admin's later edit cannot rewrite it. */}
                          {order.savedToman ? (
                            <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-xl">
                              <Tag className="w-3.5 h-3.5" />
                              <span>
                                سود شما از تخفیف{order.savedPercent ? ` (٪${formatNumberFa(order.savedPercent)})` : ''}: {formatToman(order.savedToman)}
                              </span>
                            </div>
                          ) : null}
                          {/* The cashback this order carries, priced from each line's
                              snapshotted rate — the same promise the cart made. */}
                          {order.cashbackEarnedToman ? (
                            <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-xl">
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>کشبک این سفارش: {formatToman(order.cashbackEarnedToman)}</span>
                            </div>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Only an order that really has installments offers them.
                              When every one of them is already paid or under review the
                              same button becomes a plain "view the schedule" action. */}
                          {orderInstallments.length > 0 && (
                            <button data-store-ui="primary"
                              id={`pay-installments-btn-${order.id}`}
                              onClick={() => setSelectedOrderForInstallments(order)}
                              className="bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-black px-4 py-2 rounded-2xl text-xs flex items-center gap-1.5 shadow-md shadow-violet-600/25 transition-transform active:scale-95"
                            >
                              <Calendar className="w-3.5 h-3.5 text-black" />
                              <span>{hasPayableInstallment ? 'پرداخت اقساط' : 'مشاهده اقساط'}</span>
                            </button>
                          )}

                          {order.bankReceipt && (
                            <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-xl">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>فیش: {order.bankReceipt.trackingCode}</span>
                            </div>
                          )}

                          {/* The dedicated order page carries the full invoice —
                              every line, its add-ons and the receipts. */}
                          {onViewOrderDetails && (
                            <button
                              id={`profile-order-details-${order.id}`}
                              onClick={() => onViewOrderDetails(order.id)}
                              className="bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-500/30 font-bold px-3.5 py-2 rounded-2xl text-xs flex items-center gap-1.5 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>جزئیات سفارش و آیتم‌های اضافی</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SECTION 4: ADDRESSES TAB (آدرس‌ها) */}
      {/* ============================================================ */}
      {activeSubTab === 'addresses' && (
        <div className="space-y-6 animate-in fade-in">
          <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cs-border-subtle)] pb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--cs-text)] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span>آدرس‌های پستی ثبت‌شده جهت دریافت بازی‌ها</span>
                </h3>
                <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">سفارش‌های شما پس از تولید به این آدرس‌ها ارسال می‌شوند.</p>
              </div>

              <button data-store-ui="primary"
                onClick={() => setIsAddressModalOpen(true)}
                className="bg-violet-600 hover:bg-gradient-to-r from-violet-600 to-purple-600 text-white font-bold px-3.5 py-2 rounded-2xl text-xs flex items-center gap-1.5 transition-colors shadow-md"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>افزودن آدرس جدید</span>
              </button>
            </div>

            {(() => {
              const effectiveAddresses =
                user.addresses && user.addresses.length > 0
                  ? user.addresses
                  : authUser?.addresses || [];

              if (effectiveAddresses.length === 0) {
                return (
                  <div className="text-center py-12 space-y-3">
                    <MapPin className="w-12 h-12 text-[var(--cs-text-muted)] mx-auto" />
                    <p className="text-sm text-[var(--cs-text-muted)]">هنوز هیچ آدرسی ثبت نکرده‌اید.</p>
                    <button
                      onClick={() => setIsAddressModalOpen(true)}
                      className="text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      + ثبت اولین آدرس پستی
                    </button>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {effectiveAddresses.map((addr) => (
                    <div
                      key={addr.id}
                      className={`p-5 rounded-3xl border transition-all space-y-3 relative ${
                        addr.isDefault
                          ? 'bg-violet-500/10 border-violet-500/40 shadow-lg'
                          : 'bg-[var(--cs-surface-raised)] border-[var(--cs-border-subtle)] hover:border-[var(--cs-border-medium)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <strong className="text-sm font-bold text-[var(--cs-text)]">
                            {addr.recipientName || addr.receiverName || addr.title || 'تحویل‌گیرنده'}
                          </strong>
                          {addr.isDefault && (
                            <span className="text-[10px] bg-gradient-to-r from-violet-600 to-purple-600 text-white font-bold px-2 py-0.5 rounded-full">
                              آدرس پیش‌فرض
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {!addr.isDefault && (
                            <button
                              onClick={() => handleSetDefaultAddress(addr.id)}
                              className="text-[11px] text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-400 underline"
                            >
                              انتخاب به عنوان پیش‌فرض
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteAddress(addr.id)}
                            className="text-[var(--cs-text-muted)] hover:text-rose-600 dark:hover:text-rose-400 p-1 transition-colors"
                            title="حذف آدرس"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-[var(--cs-text-secondary)] leading-relaxed">
                        {addr.province}، {addr.city}، {addr.fullAddress}
                      </p>

                      <div className="flex items-center justify-between pt-2 border-t border-[var(--cs-border-subtle)] text-[11px] text-[var(--cs-text-muted)] font-mono">
                        <span>کد پستی: {addr.postalCode}</span>
                        <span>تلفن: {addr.phone || addr.receiverPhone || '-'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SECTION 5: PROFILE SETTINGS TAB (اطلاعات حساب) */}
      {/* ============================================================ */}
      {activeSubTab === 'settings' && (
        <div className="space-y-6 animate-in fade-in">
          <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] rounded-3xl p-6 sm:p-8 space-y-6 max-w-3xl">
            <div className="border-b border-[var(--cs-border-subtle)] pb-4">
              <h3 className="text-base font-bold text-[var(--cs-text)] flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>اطلاعات حساب کاربری و تنظیمات ورود</span>
              </h3>
              <p className="text-xs text-[var(--cs-text-muted)] mt-0.5">
                نام نمایشی همان نامی است که در فروشگاه با آن خطاب می‌شوید؛ نام روی بسته، نام گیرندهٔ هر آدرس است.
              </p>
            </div>

            {profileError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-500 p-3 rounded-2xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{profileError}</span>
              </div>
            )}

            {profileSavedMsg && (
              <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 p-3 rounded-2xl text-xs flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4" />
                <span>اطلاعات حساب با موفقیت ذخیره و به‌روزرسانی شد.</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">نام نمایشی (در فروشگاه با این نام خطاب می‌شوید):</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-4 py-2.5 text-[var(--cs-text)] focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">نام و نام خانوادگی (نام واقعی):</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثلاً: سارا محمدی"
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-4 py-2.5 text-[var(--cs-text)] focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">آدرس ایمیل:</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-4 py-2.5 text-[var(--cs-text)] focus:outline-none focus:border-violet-500 font-mono text-left"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">شماره تلفن همراه (شمارهٔ ورود، غیرقابل تغییر):</label>
                  {/* The phone is the login identity — this field used to be
                      editable and the edit was silently thrown away. */}
                  <input
                    type="text"
                    value={user.phone}
                    readOnly
                    disabled
                    className="w-full bg-[var(--cs-surface-deep)] border border-[var(--cs-border-subtle)] rounded-2xl px-4 py-2.5 text-[var(--cs-text-muted)] font-mono text-left cursor-not-allowed"
                  />
                  <p className="text-[11px] text-[var(--cs-text-muted)]">
                    برای تغییر شمارهٔ ورود با پشتیبانی تماس بگیرید.
                  </p>
                </div>
              </div>

              <div className="pt-3">
                <button data-store-ui="primary"
                  type="submit"
                  disabled={profileSaving}
                  className="bg-violet-600 hover:bg-gradient-to-r from-violet-600 to-purple-600 disabled:opacity-60 text-white font-bold px-6 py-2.5 rounded-2xl transition-colors shadow-md text-xs"
                >
                  {profileSaving ? 'در حال ذخیره…' : 'ذخیره تغییرات مشخصات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: FULL RECEIPT PREVIEW (پیش‌نمایش تمام‌صفحه فیش) */}
      {/* ============================================================ */}
      {previewReceiptUrl && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-3xl max-w-lg w-full p-5 space-y-4 relative">
            <div className="flex items-center justify-between border-b border-[var(--cs-border-subtle)] pb-3">
              <h3 className="text-sm font-bold text-[var(--cs-text)] flex items-center gap-2">
                <Receipt className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>تصویر فیش واریز ثبت‌شده</span>
              </h3>
              <button
                onClick={() => setPreviewReceiptUrl(null)}
                className="text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-hidden rounded-2xl border border-white/10 bg-black flex items-center justify-center">
              <img
                src={previewReceiptUrl}
                alt="Receipt Full"
                className="w-full h-auto max-h-[68vh] object-contain"
              />
            </div>
            <button
              onClick={() => setPreviewReceiptUrl(null)}
              className="w-full bg-[var(--cs-surface-raised)] hover:bg-[var(--cs-surface-high)] text-[var(--cs-text)] text-xs font-bold py-2.5 rounded-xl border border-[var(--cs-border-subtle)]"
            >
              بستن
            </button>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: DEDICATED ORDER INSTALLMENT PAYMENT MODAL */}
      {/* ============================================================ */}
      {selectedOrderForInstallments && orders.some(order =>
        order.id === selectedOrderForInstallments.id && canPayOrder(order)) && (
        <OrderInstallmentsModal
          order={selectedOrderForInstallments}
          user={user}
          vendors={vendors}
          onClose={() => setSelectedOrderForInstallments(null)}
          onUploadReceipt={(orderId, stageNumber, receiptData) => {
            if (!onUploadReceipt) {
              return Promise.resolve({
                ok: false,
                message: 'ثبت رسید از این صفحه فعال نیست؛ لطفاً از صفحه «سفارش‌ها» رسید را ارسال کنید.',
              });
            }
            return onUploadReceipt(orderId, {
              imageUrl: receiptData.imageUrl,
              stageNumber,
              trackingCode: receiptData.trackingCode,
              amountToman: 0,
              notes: receiptData.notes
            });
          }}
          onUpdateOrder={(updatedOrder) => {
            setSelectedOrderForInstallments(updatedOrder);
          }}
        />
      )}

      {/* ============================================================ */}
      {/* MODAL: ADD ADDRESS (افزودن آدرس پستی) */}
      {/* ============================================================ */}
      {isAddressModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div data-store-ui="panel" className="bg-[var(--cs-surface)] border border-[var(--cs-border-medium)] rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-[var(--cs-border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-violet-500/20 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-[var(--cs-text)]">افزودن آدرس پستی جدید</h3>
              </div>
              <button
                onClick={() => setIsAddressModalOpen(false)}
                className="text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] text-lg p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAddress} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">نام و نام خانوادگی تحویل‌گیرنده:</label>
                  <input
                    type="text"
                    value={newRecipientName}
                    onChange={(e) => setNewRecipientName(e.target.value)}
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-3.5 py-2.5 text-[var(--cs-text)] focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">شماره تلفن تماس:</label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-3.5 py-2.5 text-[var(--cs-text)] font-mono text-left focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">استان:</label>
                  <input
                    type="text"
                    value={newProvince}
                    onChange={(e) => setNewProvince(e.target.value)}
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-3.5 py-2.5 text-[var(--cs-text)] focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[var(--cs-text-secondary)] font-bold block">شهر:</label>
                  <input
                    type="text"
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-3.5 py-2.5 text-[var(--cs-text)] focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[var(--cs-text-secondary)] font-bold block">نشانی کامل پستی (خیابان، کوچه، پلاک، زنگ):</label>
                <textarea
                  value={newFullAddress}
                  onChange={(e) => setNewFullAddress(e.target.value)}
                  rows={3}
                  className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl p-3.5 text-[var(--cs-text)] focus:outline-none focus:border-violet-500 resize-none"
                  placeholder="تهران، خیابان ولیعصر..."
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[var(--cs-text-secondary)] font-bold block">کد پستی ۱۰ رقمی:</label>
                <input
                  type="text"
                  value={newPostalCode}
                  onChange={(e) => setNewPostalCode(e.target.value)}
                  className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cs-border-subtle)] rounded-2xl px-3.5 py-2.5 text-[var(--cs-text)] font-mono text-left focus:outline-none focus:border-violet-500"
                  required
                />
              </div>

              {addressSaveError && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{addressSaveError}</span>
                </div>
              )}

              <button data-store-ui="primary"
                type="submit"
                disabled={addressSaving}
                className="w-full bg-violet-600 hover:bg-gradient-to-r from-violet-600 to-purple-600 disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl transition-colors text-xs flex items-center justify-center gap-2 shadow-lg shadow-violet-600/20"
              >
                {addressSaving ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>در حال ذخیره آدرس...</span>
                  </>
                ) : (
                  'ثبت و ذخیره آدرس'
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
