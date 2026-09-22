'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Flame,
  Layers,
  Building2,
  Search,
  Filter,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  PackagePlus,
  Compass,
  CreditCard,
  ClipboardList,
  ShoppingBag,
  Dices,
  PackageX,
  User as UserIcon
} from 'lucide-react';

import {
  BoardGame,
  KickstarterCampaign,
  Vendor,
  Order,
  CartItem,
  User,
  GameEdition,
  CartSleeveSelection,
  CampaignTier,
  CardSleeve,
  SelectedAddon,
  InstallmentPlanConfig
} from './types';

import { useAuth } from './context/AuthContext';

import {
  generateCampaignJsonLd,
  generateGameJsonLd,
  formatToman,
  formatNumberFa,
  calculateInstallmentBreakdown
} from './lib/utils';

// Components
import { Navbar } from './components/Navbar';
import { KickstarterHero } from './components/KickstarterHero';
import { KickstarterCard } from './components/KickstarterCard';
import { GameCard } from './components/GameCard';
import { CampaignDetailView } from './components/CampaignDetailView';
import { GameDetailView } from './components/GameDetailView';
import { VendorDetailView } from './components/VendorDetailView';
import { SleeveCalculatorModal } from './components/SleeveCalculatorModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { OrdersTrackerView } from './components/OrdersTrackerView';
import { VendorAdminDashboard } from './components/VendorAdminDashboard';
import { UserProfileDashboard } from './components/UserProfileDashboard';
import { AuthForm } from './components/AuthForm';
import { HomeGraphicGrid } from './components/HomeGraphicGrid';
import { MusicAtmosphereView } from './components/MusicAtmosphereView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Footer } from './components/Footer';

export type StorefrontView =
  | 'home'
  | 'kickstarter'
  | 'games'
  | 'shop'
  | 'vendors'
  | 'orders'
  | 'admin'
  | 'profile'
  | 'music'
  | 'checkout';

export interface StorefrontRoute {
  view: StorefrontView;
  campaignSlug?: string;
  gameSlug?: string;
  vendorSlug?: string;
}

interface AppProps {
  route?: StorefrontRoute;
}

const CART_STORAGE_KEY = 'onito-storefront-cart-v1';

/**
 * In-memory catalog cache. App Router remounts <App> on every navigation and
 * the old code re-downloaded campaigns/games/vendors each time — the single
 * biggest mobile slowdown. Stale data paints instantly and revalidates in the
 * background; fully-fresh data (< 60s old) skips the network entirely.
 */
const CATALOG_CACHE_TTL_MS = 60_000;
let catalogCache: {
  at: number;
  data: { campaigns: KickstarterCampaign[]; games: BoardGame[]; vendors: Vendor[] } | null;
} = { at: 0, data: null };

export default function App({ route = { view: 'home' } }: AppProps) {
  const router = useRouter();

  // App-wide data (initialized empty - fetched from database)
  const [campaigns, setCampaigns] = useState<KickstarterCampaign[]>([]);
  const [games, setGames] = useState<BoardGame[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dbError, setDbError] = useState<boolean>(false);
  const { user: authUser, tokens, isAuthenticated, logout } = useAuth();
  const defaultGuest: User = {
    id: 'guest',
    phone: '',
    displayName: 'مهمان',
    username: 'guest',
    role: 'user' as const,
    addresses: [],
    createdAt: new Date().toISOString(),
  };
  const [displayUser, setDisplayUser] = useState<User>(defaultGuest);
  // Sync displayUser when auth state changes
  useEffect(() => {
    if (authUser) setDisplayUser(authUser);
    else setDisplayUser(defaultGuest);
  }, [authUser]);
  const currentUser = displayUser;
  const setCurrentUser = setDisplayUser;

  // Cart & Commerce. Route transitions remount the page component, so the cart
  // is persisted locally while the user moves through App Router pages.
  const [cart, setCart] = useState<CartItem[]>([]);
  const [hasRestoredCart, setHasRestoredCart] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [couponCode, setCouponCode] = useState('');

  useEffect(() => {
    try {
      const savedCart = window.localStorage.getItem(CART_STORAGE_KEY);
      if (savedCart) setCart(JSON.parse(savedCart) as CartItem[]);
    } catch {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } finally {
      setHasRestoredCart(true);
    }
  }, []);

  useEffect(() => {
    if (!hasRestoredCart) return;
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  }, [cart, hasRestoredCart]);

  // App Router is the source of truth for the active screen and detail pages.
  const routeView = route.view;
  const activeTab = (routeView === 'checkout'
    ? 'shop'
    : routeView === 'shop'
      ? 'games'
      : routeView) as Exclude<StorefrontView, 'checkout' | 'shop'>;
  const selectedCampaignId = useMemo(() => {
    if (!route.campaignSlug) return null;
    return campaigns.find((campaign) => campaign.slug === route.campaignSlug || campaign.id === route.campaignSlug)?.id || null;
  }, [campaigns, route.campaignSlug]);
  const selectedGameId = useMemo(() => {
    if (!route.gameSlug) return null;
    return games.find((game) => game.slug === route.gameSlug || game.id === route.gameSlug)?.id || null;
  }, [games, route.gameSlug]);
  const selectedVendorId = useMemo(() => {
    if (!route.vendorSlug) return null;
    return vendors.find((vendor) => vendor.slug === route.vendorSlug || vendor.id === route.vendorSlug)?.id || null;
  }, [vendors, route.vendorSlug]);
  const isCheckingOut = routeView === 'checkout';

  // Modals & Popups
  const [sleeveAdvisorGame, setSleeveAdvisorGame] = useState<BoardGame | null>(null);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('همه');
  const [selectedMechanism, setSelectedMechanism] = useState<string>('همه');
  const [campaignFilter, setCampaignFilter] = useState<'all' | 'active' | 'ending' | 'funded'>('all');
  const [sortBy, setSortBy] = useState<'bgg' | 'priceAsc' | 'priceDesc' | 'newest'>('bgg');

  // Load from API on mount — catalog via the in-memory cache (instant paint on
  // navigation), orders always fresh (user-scoped, must not be cached).
  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      const cached = catalogCache.data;
      const isFresh = !!cached && Date.now() - catalogCache.at < CATALOG_CACHE_TTL_MS;
      if (cached) {
        setCampaigns(cached.campaigns);
        setGames(cached.games);
        setVendors(cached.vendors);
      }
      setIsLoading(!isFresh);

      try {
        const [cRes, gRes, vRes, oRes] = await Promise.allSettled([
          fetch('/api/campaigns').then(r => r.json()),
          fetch('/api/games').then(r => r.json()),
          fetch('/api/vendors').then(r => r.json()),
          fetch('/api/orders', {
            headers: tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {},
          }).then(r => r.json())
        ]);
        if (cancelled) return;

        let hasDbError = false;
        const next: Partial<NonNullable<typeof catalogCache.data>> = {};

        if (cRes.status === 'fulfilled' && cRes.value?.success) {
          next.campaigns = cRes.value.data || [];
        } else {
          hasDbError = true;
        }

        if (gRes.status === 'fulfilled' && gRes.value?.success) {
          next.games = gRes.value.data || [];
        } else {
          hasDbError = true;
        }

        if (vRes.status === 'fulfilled' && vRes.value?.success) {
          next.vendors = vRes.value.data || [];
        } else {
          hasDbError = true;
        }

        if (oRes.status === 'fulfilled' && oRes.value?.success) {
          setOrders(oRes.value.data || []);
        } else {
          setOrders([]);
        }

        if (next.campaigns || next.games || next.vendors) {
          const merged = { ...cached, ...next } as NonNullable<typeof catalogCache.data>;
          catalogCache = { at: Date.now(), data: merged };
          setCampaigns(merged.campaigns);
          setGames(merged.games);
          setVendors(merged.vendors);
        }

        // With a cached copy on screen, a failed refresh must not blank the UI.
        setDbError(hasDbError && !catalogCache.data);
      } catch (e) {
        console.error('Error loading data from database', e);
        if (!catalogCache.data) {
          setCampaigns([]);
          setGames([]);
          setVendors([]);
          setOrders([]);
          setDbError(true);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadData();
    return () => { cancelled = true; };
  }, [tokens]);

  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  // SEO JSON-LD injection
  useEffect(() => {
    const existingScript = document.getElementById('onito-json-ld');
    if (existingScript) existingScript.remove();

    let jsonLdObj: any = null;

    if (selectedCampaignId) {
      const camp = campaigns.find(c => c.id === selectedCampaignId);
      if (camp) jsonLdObj = generateCampaignJsonLd(camp);
    } else if (selectedGameId) {
      const g = games.find(g => g.id === selectedGameId);
      if (g) jsonLdObj = generateGameJsonLd(g);
    }

    if (jsonLdObj) {
      const script = document.createElement('script');
      script.id = 'onito-json-ld';
      script.type = 'application/ld+json';
      script.text = JSON.stringify(jsonLdObj);
      document.head.appendChild(script);
    }
  }, [selectedCampaignId, selectedGameId, campaigns, games]);

  // Handle Cart Operations
  const handleAddGameToCart = (
    game: BoardGame,
    selectedEdition?: GameEdition,
    selectedSleeves: CartSleeveSelection[] = []
  ) => {
    const edition = selectedEdition || game.editions[0];
    const unitPrice = game.priceToman + (edition?.priceModifierToman || 0);

    const existingIndex = cart.findIndex(item => item.gameId === game.id && item.editionId === edition?.id);

    if (existingIndex > -1) {
      const updated = [...cart];
      updated[existingIndex].quantity += 1;
      setCart(updated);
    } else {
      const newItem: CartItem = {
        id: `cart_item_${Date.now()}`,
        gameId: game.id,
        gameTitleFa: game.titleFa,
        gameTitleEn: game.titleEn,
        coverImage: game.images.cover,
        vendorId: game.vendorId,
        vendorName: game.vendor?.nameFa || 'مستفیل',
        isKickstarter: false,
        editionId: edition?.id,
        editionName: edition?.name,
        unitPriceToman: unitPrice,
        quantity: 1,
        selectedSleeves
      };
      setCart(prev => [...prev, newItem]);
    }

    showToast(`بازی «${game.titleFa}» به سبد خرید اضافه شد! 🎲`);
    setIsCartOpen(true);
  };

  const handlePledgeCampaign = (
    campaign: KickstarterCampaign,
    tier: CampaignTier,
    includeSleeves: boolean = false
  ) => {
    const sleeves: CartSleeveSelection[] = [];
    if (includeSleeves && campaign.game?.sleeves) {
      campaign.game.sleeves.forEach(s => {
        const packs = Math.ceil(s.cardCount / s.packQuantity);
        sleeves.push({
          sleeveId: s.id,
          name: s.name,
          packCount: packs,
          pricePerPackToman: s.pricePerPackToman,
          sizeDescription: `${s.widthMm} × ${s.heightMm} میلی‌متر`
        });
      });
    }

    const newItem: CartItem = {
      id: `pledge_${Date.now()}`,
      gameId: campaign.game?.id || campaign.gameId || campaign.id,
      gameTitleFa: campaign.titleFa,
      gameTitleEn: campaign.titleEn,
      coverImage: tier.thumbnail || campaign.heroBanner,
      vendorId: campaign.vendorId,
      vendorName: campaign.vendor?.nameFa || 'مستفیل',
      isKickstarter: true,
      campaignId: campaign.id,
      tierId: tier.id,
      tierTitle: tier.titleFa,
      unitPriceToman: tier.pledgeAmountToman || tier.priceToman,
      quantity: 1,
      selectedSleeves: sleeves
    };

    setCart(prev => [...prev, newItem]);
    showToast(`پیش‌خرید «${tier.titleFa}» به سبد افزوده شد! ⭐`);
    setIsCartOpen(true);
  };

  const handlePreorderProduct = (
    campaign: KickstarterCampaign,
    selectedAddons: SelectedAddon[],
    selectedPlan: InstallmentPlanConfig,
    quantity: number = 1
  ) => {
    const basePrice = campaign.basePriceToman || campaign.tiers?.[0]?.priceToman || 2850000;
    const addonsTotal = selectedAddons.reduce((sum, a) => sum + a.priceToman, 0);
    // CartItem stores per-unit installment values; quantity is applied by the
    // cart/checkout calculation so it is not multiplied twice.
    const totalItemBase = basePrice + addonsTotal;
    const breakdown = calculateInstallmentBreakdown(totalItemBase, selectedPlan);

    const newItem: CartItem = {
      id: `preorder_${campaign.id}_${Date.now()}`,
      gameId: campaign.gameId || campaign.id,
      gameTitleFa: campaign.titleFa,
      gameTitleEn: campaign.titleEn,
      coverImage: campaign.heroBanner,
      vendorId: campaign.vendorId,
      vendorName: campaign.vendor?.nameFa || 'مستفیل',
      isKickstarter: true,
      campaignId: campaign.id,
      unitPriceToman: basePrice,
      selectedAddons,
      addonsTotalPriceToman: addonsTotal,
      selectedInstallmentPlanId: selectedPlan.id,
      selectedInstallmentPlanTitle: selectedPlan.title,
      advancePayableTodayToman: breakdown.advancePayableTodayToman,
      totalPayableToman: breakdown.totalPayableToman,
      installmentStages: breakdown.stages,
      installmentPlan: selectedPlan,
      quantity,
      selectedSleeves: []
    };

    setCart(prev => [...prev, newItem]);
    showToast(`پیش‌خرید «${campaign.titleFa}» با پیش‌پرداخت ${selectedPlan.title} ثبت شد! 🎲`);
    setIsCartOpen(true);
  };

  const handleUpdateCartQuantity = (itemId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === itemId) {
        const newQty = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    }));
  };

  const handleRemoveCartItem = (itemId: string) => {
    setCart(prev => prev.filter(i => i.id !== itemId));
    showToast('ردیف کالا از سبد خرید حذف شد.', 'info');
  };

  const handleRemoveSleeveFromItem = (itemId: string, sleeveId: string) => {
    setCart(prev => prev.map(item => {
      if (item.id === itemId) {
        return {
          ...item,
          selectedSleeves: item.selectedSleeves.filter(s => s.sleeveId !== sleeveId)
        };
      }
      return item;
    }));
  };

  // The discount amount always comes from the backend validation (see
  // CartDrawer) — the server is the only source of truth for coupon math.
  const handleApplyCoupon = (code: string, discountToman: number) => {
    setCouponCode(code);
    setDiscountAmount(discountToman);
  };

  const handleAddSleevesFromModal = (game: BoardGame, sleevesSelection: CartSleeveSelection[]) => {
    // If game exists in cart, add sleeves to it, else create cart item
    const existing = cart.find(i => i.gameId === game.id);
    if (existing) {
      setCart(prev => prev.map(i => i.id === existing.id ? { ...i, selectedSleeves: sleevesSelection } : i));
    } else {
      handleAddGameToCart(game, undefined, sleevesSelection);
    }
    setSleeveAdvisorGame(null);
    showToast('پک اسلیوهای سفارشی به سبد اعمال شد! 🛡️');
  };

  // Order Submission & Admin Handlers
  const handleOrderSuccess = (newOrder: Order) => {
    // The backend is the source of truth: refresh the mapped list so the
    // tracker shows the real order (statuses, installments, items) instead
    // of the optimistic local payload.
    if (tokens?.accessToken) {
      fetch('/api/orders', {
        headers: { Authorization: `Bearer ${tokens.accessToken}` },
      })
        .then(r => r.json())
        .then(res => {
          if (res.success && Array.isArray(res.data)) setOrders(res.data);
        })
        .catch(() => {
          setOrders(prev => [newOrder, ...prev]);
        });
    } else {
      setOrders(prev => [newOrder, ...prev]);
    }
    setCart([]);
    try {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } catch {
      // Storage can be disabled; the in-memory cart has still been cleared.
    }

    showToast(`سفارش شماره ${newOrder.orderNumber} با موفقیت ثبت شد! 🎉`);
    router.push('/orders');
  };

  const handleApproveReceipt = (orderId: string) => {
    setOrders(prev => prev.map(o => o.id === orderId ? {
      ...o,
      paymentStatus: 'verified_paid',
      orderStatus: 'processing'
    } : o));
    showToast('فیش واریزی با موفقیت تایید و سفارش وارد خط پردازش شد! ✅');
  };

  const handleRejectReceipt = (orderId: string, reason: string) => {
    setOrders(prev => prev.map(o => o.id === orderId ? {
      ...o,
      paymentStatus: 'rejected',
      notes: reason
    } : o));
    showToast('فیش واریزی رد گردید و به کاربر اطلاع‌رسانی شد.', 'error');
  };

  const handleApproveInstallmentReceipt = (orderId: string, stageNumber: number) => {
    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        const updatedStages = o.installmentStages?.map(stage => {
          if (stage.stageNumber === stageNumber) {
            return { ...stage, status: 'paid' as const, paidDate: 'امروز (تایید حسابداری)' };
          }
          return stage;
        });
        const updatedSchedule = o.installmentSchedule?.map(inst => {
          if (inst.installmentNumber === stageNumber) {
            return { ...inst, status: 'paid' as const, paidDate: 'امروز' };
          }
          return inst;
        });
        return { ...o, installmentStages: updatedStages, installmentSchedule: updatedSchedule };
      }
      return o;
    }));
    showToast(`فیش قسط شماره ${stageNumber} تایید و به عنوان پرداخت‌شده ثبت گردید! ✅`);
  };

  const handleRejectInstallmentReceipt = (orderId: string, stageNumber: number, reason: string) => {
    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        const updatedStages = o.installmentStages?.map(stage => {
          if (stage.stageNumber === stageNumber) {
            return { ...stage, status: 'pending' as const, paidDate: undefined };
          }
          return stage;
        });
        return { ...o, installmentStages: updatedStages, notes: reason };
      }
      return o;
    }));
    showToast(`فیش قسط شماره ${stageNumber} رد شد و قسط در حالت پرداخت‌نشده قرار گرفت.`, 'error');
  };

  const handleApproveWalletDeposit = (txId: string) => {
    setCurrentUser(prevUser => {
      const currentWallet = prevUser.wallet || {
        balanceToman: 0,
        blockedBalanceToman: 0,
        cashbackEarnedToman: 0,
        totalSpentToman: 0,
        transactions: []
      };

      const targetTx = (currentWallet.transactions || []).find(t => t.id === txId);
      const addedAmount = targetTx?.amountToman || 0;

      const updatedTxs = (currentWallet.transactions || []).map(tx => {
        if (tx.id === txId) {
          return { ...tx, status: 'success' as const };
        }
        return tx;
      });

      return {
        ...prevUser,
        wallet: {
          ...currentWallet,
          balanceToman: currentWallet.balanceToman + addedAmount,
          transactions: updatedTxs
        }
      };
    });
    showToast('فیش شارژ کیف پول تایید شد و موجودی کاربر افزایش یافت! 💳');
  };

  const handleRejectWalletDeposit = (txId: string, reason: string) => {
    setCurrentUser(prevUser => {
      const currentWallet = prevUser.wallet || {
        balanceToman: 0,
        blockedBalanceToman: 0,
        cashbackEarnedToman: 0,
        totalSpentToman: 0,
        transactions: []
      };

      const updatedTxs = (currentWallet.transactions || []).map(tx => {
        if (tx.id === txId) {
          return { ...tx, status: 'rejected' as const, descriptionFa: `رد شده: ${reason}` };
        }
        return tx;
      });

      return {
        ...prevUser,
        wallet: {
          ...currentWallet,
          transactions: updatedTxs
        }
      };
    });
    showToast('فیش شارژ کیف پول رد شد.', 'error');
  };

  const handlePayInstallment = (orderId: string, installmentNumber: number, cartItemId?: string) => {
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      const matchesLine = (lineItemId?: string) => !cartItemId || !lineItemId || lineItemId === cartItemId;
      const updatedSchedule = o.installmentSchedule?.map(inst => {
        if (inst.installmentNumber === installmentNumber && matchesLine(inst.cartItemId)) {
          return { ...inst, status: 'paid' as const, paidDate: 'امروز' };
        }
        return inst;
      });
      const updatedStages = o.installmentStages?.map(stage => {
        if (stage.stageNumber === installmentNumber && matchesLine(stage.cartItemId)) {
          return { ...stage, status: 'paid' as const, paidDate: 'امروز' };
        }
        return stage;
      });
      return { ...o, installmentSchedule: updatedSchedule, installmentStages: updatedStages };
    }));
    showToast(`رسید قسط شماره ${installmentNumber} برای بررسی ناشر ارسال شد.`);
  };


  const handleUploadReceiptForOrder = (orderId: string, receiptData: {
    receiptImageUrl: string;
    installmentNumber?: number;
    cartItemId?: string;
  }) => {
    // When the receipt belongs to a specific installment, it must reach the
    // installments module (POST /api/v1/installments/:id/pay) — the order
    // receipt endpoint would attach it to the order-level payment instead.
    let installmentId: string | undefined;
    if (receiptData.installmentNumber !== undefined) {
      const order = orders.find((o) => o.id === orderId);
      const inst = order?.installmentSchedule?.find(
        (i) =>
          i.installmentNumber === receiptData.installmentNumber &&
          (!receiptData.cartItemId || !i.cartItemId || i.cartItemId === receiptData.cartItemId)
      );
      installmentId = inst?.id;
    }

    // Also persist to backend when authenticated
    if (tokens?.accessToken) {
      const url = installmentId
        ? `/api/installments/${installmentId}/pay`
        : `/api/orders/${orderId}/upload-receipt`;
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify({ receiptImageUrl: receiptData.receiptImageUrl }),
      }).catch(() => {}); // fire-and-forget; UI already updated locally
    }

    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;

      const matchesLine = (lineItemId?: string) => !receiptData.cartItemId || !lineItemId || lineItemId === receiptData.cartItemId;
      const updatedSchedule = receiptData.installmentNumber === undefined
        ? o.installmentSchedule
        : o.installmentSchedule?.map(inst => inst.installmentNumber === receiptData.installmentNumber && matchesLine(inst.cartItemId)
          ? {
              ...inst,
              status: 'under_review' as const,
              receiptImageUrl: receiptData.receiptImageUrl
            }
          : inst);
      const updatedStages = receiptData.installmentNumber === undefined
        ? o.installmentStages
        : o.installmentStages?.map(stage => stage.stageNumber === receiptData.installmentNumber && matchesLine(stage.cartItemId)
          ? {
              ...stage,
              status: 'under_review' as const,
              receiptImageUrl: receiptData.receiptImageUrl
            }
          : stage);

      const existingDetails = o.cardToCardDetails;
      const firstItem = o.items[0];
      const fallbackVendor = vendors.find(vendor => vendor.id === firstItem?.vendorId);
      const updatedCardToCardDetails = {
        vendorId: existingDetails?.vendorId || firstItem?.vendorId || fallbackVendor?.id || '',
        vendorName: existingDetails?.vendorName || firstItem?.vendorName || fallbackVendor?.nameFa || 'فروشگاه',
        bankName: existingDetails?.bankName || fallbackVendor?.bankCardInfo?.bankName || 'بانک',
        cardNumber: existingDetails?.cardNumber || fallbackVendor?.bankCardInfo?.cardNumber || '',
        shebaNumber: existingDetails?.shebaNumber || fallbackVendor?.bankCardInfo?.shebaNumber || '',
        accountHolder: existingDetails?.accountHolder || fallbackVendor?.bankCardInfo?.accountHolderName || '',
        ...existingDetails,
        receiptImageUrl: receiptData.receiptImageUrl
      };

      return {
        ...o,
        paymentStatus: 'receipt_uploaded' as const,
        status: 'receipt_uploaded',
        installmentSchedule: updatedSchedule,
        installmentStages: updatedStages,
        cardToCardDetails: updatedCardToCardDetails
      };
    }));
    showToast('تصویر رسید بانکی با موفقیت ثبت و برای کارشناس مالی ارسال شد! 📄');
  };

  // App Router navigation. Each destination has a matching app/**/page.tsx
  // file, so URLs, refreshes, and browser history all resolve correctly.
  const handleNavClick = (tab: 'kickstarter' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile' | 'shop' | 'home' | 'music') => {
    const paths = {
      home: '/',
      kickstarter: '/kickstarter',
      games: '/shop',
      shop: '/shop',
      vendors: '/vendors',
      orders: '/orders',
      admin: '/admin',
      profile: '/profile',
      music: '/music',
    } as const;

    router.push(paths[tab]);
  };

  const handleSelectCampaign = (campaignId: string) => {
    const campaign = campaigns.find((candidate) => candidate.id === campaignId);
    router.push(`/kickstarter/${campaign?.slug || campaignId}`);
  };

  const handleSelectGame = (gameId: string) => {
    const game = games.find((candidate) => candidate.id === gameId);
    router.push(`/shop/${game?.slug || gameId}`);
  };

  const handleSelectVendor = (vendorId: string) => {
    const vendor = vendors.find((candidate) => candidate.id === vendorId);
    router.push(`/vendors/${vendor?.slug || vendorId}`);
  };

  // Filtered Games (Only In-Stock Games for the Store tab)
  const filteredGames = useMemo(() => {
    return games.filter(g => {
      // Only show items currently in stock in the Store
      if (!g.inStock) return false;

      const matchSearch = searchQuery === '' ||
        g.titleFa.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.titleEn.toLowerCase().includes(searchQuery.toLowerCase());

      const matchCat = selectedCategory === 'همه' || g.categories.includes(selectedCategory);
      const matchMech = selectedMechanism === 'همه' || g.mechanisms.includes(selectedMechanism);

      return matchSearch && matchCat && matchMech;
    }).sort((a, b) => {
      if (sortBy === 'bgg') return (a.bggRank || 9999) - (b.bggRank || 9999);
      if (sortBy === 'priceAsc') return a.priceToman - b.priceToman;
      if (sortBy === 'priceDesc') return b.priceToman - a.priceToman;
      return b.yearPublished - a.yearPublished;
    });
  }, [games, searchQuery, selectedCategory, selectedMechanism, sortBy]);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter(c => {
      if (campaignFilter === 'active') return c.status === 'active';
      if (campaignFilter === 'funded') return c.raisedToman >= c.goalToman;
      if (campaignFilter === 'ending') return c.daysRemaining <= 10;
      return true;
    });
  }, [campaigns, campaignFilter]);

  const heroCampaign = campaigns[0] || null;

  // Homepage showcase: the first in-stock games of the (already sorted)
  // catalog list — keeps the "موجود در انبار" promise honest and puts
  // freshly added products up front.
  const homeShowcaseGames = useMemo(
    () => filteredGames.filter((g) => g.inStock).slice(0, 4),
    [filteredGames]
  );

  return (
    <div className="w-full min-w-0 min-h-screen overflow-x-clip bg-[var(--cs-canvas)] text-[var(--cs-text)] font-sans selection:bg-purple-600 selection:text-white flex flex-col justify-between">

      {/* Toast Notification Alert */}
      {toastMessage && (
        <div className={`fixed bottom-20 sm:bottom-6 left-4 sm:left-6 z-50 px-4 sm:px-5 py-3 sm:py-3.5 rounded-2xl shadow-2xl border text-xs sm:text-sm font-bold flex items-center gap-2.5 animate-in slide-in-from-bottom backdrop-blur-xl ${
          toastMessage.type === 'error'
            ? 'bg-rose-950/90 text-rose-200 border-rose-800 shadow-rose-950/30'
            : 'bg-[var(--cs-surface)]/95 text-violet-700 dark:text-violet-300 border-violet-500/30 shadow-violet-950/20'
        }`}>
          {toastMessage.type === 'error' ? (
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          ) : (
            <Sparkles className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Main Top Navigation */}
      <Navbar
        cartCount={cart.reduce((sum, i) => sum + i.quantity, 0)}
        openCart={() => setIsCartOpen(true)}
        onOpenCart={() => setIsCartOpen(true)}
        activeTab={activeTab === 'games' ? 'shop' : activeTab}
        onNavigate={handleNavClick}
        user={currentUser}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onSelectGame={handleSelectGame}
        onSelectCampaign={handleSelectCampaign}
      />

      {/* Main Content Area */}
      <main className="w-full min-w-0 overflow-x-clip flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">

        {/* Database Connection Error Notice */}
        {dbError && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div className="bg-rose-950/40 border border-rose-500/30 text-rose-300 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
                <span>خطا در برقراری ارتباط با پایگاه داده — داده‌ای یافت نشد.</span>
              </div>
              <button
                onClick={() => window.location.reload()}
                className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/30 rounded-xl text-xs font-bold transition-all shrink-0"
              >
                تلاش مجدد
              </button>
            </div>
          </div>
        )}

        {/* VIEW 1: Checkout Process */}
        {isCheckingOut ? (
          <CheckoutView
            items={cart}
            user={currentUser}
            onBack={() => router.push('/shop')}
            discountAmount={discountAmount}
            couponCode={couponCode}
            onOrderSuccess={handleOrderSuccess}
          />
        ) : selectedCampaignId ? (
          /* VIEW 2: Single Kickstarter Campaign View */
          (() => {
            const camp = campaigns.find(c => c.id === selectedCampaignId || c.slug === selectedCampaignId);
            if (!camp) {
              return (
                <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
                  <PackageX className="w-16 h-16 text-gray-400 mx-auto" />
                  <h2 className="text-xl font-bold text-[var(--cs-text)]">داده‌ای یافت نشد</h2>
                  <p className="text-xs text-[var(--cs-text-muted)]">
                    {dbError ? 'خطا در اتصال به پایگاه داده. لطفاً ارتباط با دیتابیس را بررسی کنید.' : 'کمپین مورد نظر یافت نشد.'}
                  </p>
                  <button
                    onClick={() => router.push('/kickstarter')}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-bold hover:brightness-110 shadow-lg shadow-violet-600/20 transition-all active:scale-95"
                  >
                    بازگشت به پیش‌خریدها
                  </button>
                </div>
              );
            }
            return (
              <CampaignDetailView
                campaign={camp}
                onBack={() => router.push('/kickstarter')}
                onPreorder={handlePreorderProduct}
                onPledgeTier={handlePledgeCampaign}
                onSelectPledgeTier={handlePledgeCampaign}
                onOpenSleeveAdvisor={(g) => setSleeveAdvisorGame(g)}
                onViewVendor={handleSelectVendor}
                onViewGame={handleSelectGame}
              />
            );
          })()
        ) : selectedGameId ? (
          /* VIEW 3: Single Board Game Specs View */
          (() => {
            const gm = games.find(g => g.id === selectedGameId || g.slug === selectedGameId);
            if (!gm) {
              return (
                <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
                  <PackageX className="w-16 h-16 text-gray-400 mx-auto" />
                  <h2 className="text-xl font-bold text-[var(--cs-text)]">داده‌ای یافت نشد</h2>
                  <p className="text-xs text-[var(--cs-text-muted)]">
                    {dbError ? 'خطا در اتصال به پایگاه داده. لطفاً ارتباط با دیتابیس را بررسی کنید.' : 'بازی مورد نظر یافت نشد.'}
                  </p>
                  <button
                    onClick={() => router.push('/shop')}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-bold hover:brightness-110 shadow-lg shadow-violet-600/20 transition-all active:scale-95"
                  >
                    بازگشت به فروشگاه
                  </button>
                </div>
              );
            }
            return (
              <GameDetailView
                game={gm}
                onBack={() => router.push('/shop')}
                onAddToCart={handleAddGameToCart}
                onOpenSleeveAdvisor={(g) => setSleeveAdvisorGame(g)}
                onViewVendor={handleSelectVendor}
                onViewCampaign={handleSelectCampaign}
              />
            );
          })()
        ) : selectedVendorId ? (
          /* VIEW 4: Publisher / Vendor Profile View */
          (() => {
            const ven = vendors.find(v => v.id === selectedVendorId || v.slug === selectedVendorId);
            if (!ven) {
              return (
                <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
                  <PackageX className="w-16 h-16 text-gray-400 mx-auto" />
                  <h2 className="text-xl font-bold text-[var(--cs-text)]">داده‌ای یافت نشد</h2>
                  <p className="text-xs text-[var(--cs-text-muted)]">
                    {dbError ? 'خطا در اتصال به پایگاه داده. لطفاً ارتباط با دیتابیس را بررسی کنید.' : 'ناشر مورد نظر یافت نشد.'}
                  </p>
                  <button
                    onClick={() => router.push('/vendors')}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-bold hover:brightness-110 shadow-lg shadow-violet-600/20 transition-all active:scale-95"
                  >
                    بازگشت به ناشران
                  </button>
                </div>
              );
            }
            return (
              <VendorDetailView
                vendor={ven}
                games={games.filter(g => g.vendorId === selectedVendorId)}
                campaigns={campaigns.filter(c => c.vendorId === selectedVendorId)}
                onBack={() => router.push('/vendors')}
                onSelectGame={handleSelectGame}
                onSelectCampaign={handleSelectCampaign}
                onOpenSleeveAdvisor={(g) => setSleeveAdvisorGame(g)}
                onAddToCart={handleAddGameToCart}
              />
            );
          })()
        ) : activeTab === 'profile' ? (
          /* VIEW 5: Sign-in (guest) OR Comprehensive User Profile Dashboard (authenticated) */
          isAuthenticated ? (
            <div className="space-y-4">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
                <p className="text-xs text-[var(--cs-text-muted)]">
                  شما با شماره <strong className="text-violet-600 dark:text-violet-400 font-mono" dir="ltr">{currentUser.phone}</strong> وارد شده‌اید
                </p>
                <button
                  onClick={() => logout()}
                  className="text-xs font-bold text-gray-400 hover:text-rose-400 bg-[var(--cs-surface)] border border-white/10 px-3.5 py-2 rounded-xl transition-colors"
                >
                  خروج از حساب
                </button>
              </div>
              <UserProfileDashboard
                user={currentUser}
                orders={orders}
                onUpdateUser={setCurrentUser}
                onViewOrderDetails={(orderId) => {
                  router.push('/orders');
                }}
                onNavigateHome={() => handleNavClick('kickstarter')}
              />
            </div>
          ) : (
            <AuthForm onSuccess={() => router.refresh()} />
          )
        ) : activeTab === 'orders' ? (
          /* VIEW 6: Orders & Bank Receipt Tracker */
          <OrdersTrackerView
            orders={orders}
            onUploadReceiptForOrder={handleUploadReceiptForOrder}
            onPayInstallment={handlePayInstallment}
          />
        ) : activeTab === 'admin' ? (
          /* VIEW 7: Admin & Vendor Portal Dashboard */
          <VendorAdminDashboard
            orders={orders}
            campaigns={campaigns}
            vendors={vendors}
            user={currentUser}
            onApproveReceipt={handleApproveReceipt}
            onRejectReceipt={handleRejectReceipt}
            onApproveInstallmentReceipt={handleApproveInstallmentReceipt}
            onRejectInstallmentReceipt={handleRejectInstallmentReceipt}
          />
        ) : activeTab === 'vendors' ? (
          /* VIEW 8: Publishers Directory */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold text-violet-700 dark:text-violet-300 bg-violet-500/10 px-3 py-1 rounded-xl border border-violet-500/20 mb-2">
                <Building2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>تولیدکنندگان و استودیوهای نشر بازی‌های رومیزی</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-[var(--cs-text)]">ناشران و تولیدکنندگان تاییدشده</h1>
              <p className="text-xs sm:text-sm text-[var(--cs-text-muted)] mt-1">
                مشاهده بیوگرافی، سوابق تولید، بازی‌های چاپ‌شده و شماره حساب‌های مستقیم بانکی هر استودیو.
              </p>
            </div>

            {vendors.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 min-w-0">
                {vendors.map((ven) => (
                  <div
                    key={ven.id}
                    onClick={() => handleSelectVendor(ven.id)}
                    className="min-w-0 bg-[var(--cs-surface)] border border-[var(--cn-200)]/70 dark:border-white/5 hover:border-violet-500/50 rounded-3xl p-5 sm:p-6 transition-all cursor-pointer group space-y-4 shadow-sm hover:shadow-xl hover:shadow-violet-500/5"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/60 dark:border-white/10 shrink-0">
                        <img src={ven.logo} alt={ven.nameFa} className="w-full h-full object-cover" />
                      </div>
                      <div>
                        <h3 className="font-bold text-base text-[var(--cs-text)] group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors">
                          {ven.nameFa}
                        </h3>
                        <p className="text-xs text-[var(--cs-text-muted)] font-mono">{ven.nameEn}</p>
                        <span className="text-[11px] text-violet-600 dark:text-violet-400 font-bold block mt-1">
                          شهر {ven.city} • امتیاز {ven.rating.toFixed(1)} / ۵
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--cs-text-muted)] line-clamp-2 leading-relaxed">
                      {ven.descriptionFa}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--cn-200)]/60 dark:border-white/5 text-xs text-[var(--cs-text-muted)]">
                      <span>شماره کارت رسمی: <strong className="text-violet-600 dark:text-violet-400 font-mono">{ven.bankCardInfo.cardNumber}</strong></span>
                      <span className="text-violet-600 dark:text-violet-400 font-bold group-hover:-translate-x-1 transition-transform">
                        مشاهده بازی‌ها ←
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-20 bg-[var(--cs-surface)] rounded-3xl border border-white/5 p-8 my-4">
                <PackageX className="w-12 h-12 text-gray-500 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-gray-200">داده‌ای یافت نشد</h3>
                <p className="text-xs text-gray-400 mt-2">
                  {dbError
                    ? 'خطا در برقراری ارتباط با پایگاه داده. لطفاً اتصال دیتابیس در Coolify را بررسی کنید.'
                    : 'در حال حاضر هیچ ناشری در سیستم ثبت نشده است.'}
                </p>
              </div>
            )}
          </div>
        ) : activeTab === 'games' ? (
          /* VIEW 8: Board Games Store Catalog (Only In-Stock Games) */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">

            {/* Catalog Header */}
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold text-violet-700 dark:text-violet-300 bg-violet-500/10 px-3 py-1 rounded-xl border border-violet-500/20 mb-2">
                <Layers className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>فروشگاه بازی‌های آماده ارسال (موجود در انبار)</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-[var(--cs-text)]">فروشگاه بردگیم‌های موجود در انبار</h1>
              <p className="text-xs sm:text-sm text-[var(--cs-text-muted)] mt-1">
                کلیه بازی‌های این بخش به صورت فیزیکی در انبار موجود بوده و بلافاصله پس از ثبت سفارش ارسال خواهند شد.
              </p>
            </div>

            {/* Filters Bar */}
            <div className="bg-[var(--cs-surface)] p-4 sm:p-6 rounded-3xl border border-[var(--cn-200)]/70 dark:border-white/5 space-y-4 shadow-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجوی عنوان بازی یا ناشر..."
                    className="w-full bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl pr-10 pl-4 py-2.5 text-xs text-[var(--cs-text)] placeholder:text-gray-400 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </div>

                {/* Category Select */}
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl px-4 py-2.5 text-xs text-[var(--cs-text)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                >
                  <option value="همه">تمام دسته‌بندی‌ها</option>
                  <option value="استراتژی">استراتژی</option>
                  <option value="علمی تخیلی">علمی تخیلی</option>
                  <option value="بقا و وحشت">بقا و وحشت</option>
                  <option value="کارت بازی">کارت بازی</option>
                </select>

                {/* Sort Option */}
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl px-4 py-2.5 text-xs text-[var(--cs-text)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                >
                  <option value="bgg">مرتب‌سازی بر اساس رتبه BGG</option>
                  <option value="priceAsc">ارزان‌ترین به گران‌ترین</option>
                  <option value="priceDesc">گران‌ترین به ارزان‌ترین</option>
                  <option value="newest">جدیدترین نسخه‌های چاپ‌شده</option>
                </select>
              </div>

              {/* Mechanism Quick Chips */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
                <span className="text-[var(--cs-text-muted)] text-[11px] shrink-0 font-medium">مکانیزم‌های داغ:</span>
                {['همه', 'Area Control', 'Engine Building', 'Hidden Roles', 'Dice Rolling', 'Modular Board'].map((m) => (
                  <button
                    key={m}
                    onClick={() => setSelectedMechanism(m)}
                    className={`px-3 py-1 rounded-xl shrink-0 transition-all font-bold ${
                      selectedMechanism === m
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] border border-[var(--cn-200)]/60 dark:border-white/5'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Games Grid */}
            {filteredGames.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
                {filteredGames.map((game) => (
                  <GameCard
                    key={game.id}
                    game={game}
                    onSelect={handleSelectGame}
                    onOpenSleeveAdvisor={(g) => setSleeveAdvisorGame(g)}
                    onAddToCart={(g) => handleAddGameToCart(g)}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-20 bg-[var(--cs-surface)] rounded-3xl border border-white/5 p-8 my-4">
                <PackageX className="w-12 h-12 text-gray-500 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-gray-200">داده‌ای یافت نشد</h3>
                <p className="text-xs text-gray-400 mt-2">
                  {dbError
                    ? 'خطا در برقراری ارتباط با پایگاه داده. لطفاً اتصال دیتابیس در Coolify را بررسی کنید.'
                    : 'در حال حاضر هیچ محصولی در فروشگاه موجود نیست.'}
                </p>
              </div>
            )}

          </div>
        ) : activeTab === 'music' ? (
          /* VIEW 9: Board Game Music & Atmosphere Ambient Soundscape Hub */
          <MusicAtmosphereView />
        ) : activeTab === 'kickstarter' ? (
          /* VIEW 10: Dedicated Kickstarter Campaigns Page */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12 animate-in fade-in py-6">
            {heroCampaign && (
              <KickstarterHero
                campaign={heroCampaign}
                onViewCampaign={handleSelectCampaign}
                onQuickPledge={(c) => handlePledgeCampaign(c, c.tiers[0])}
              />
            )}

            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Flame className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                    <h2 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">کمپین‌های پیش‌فروش و تامین مالی جمعی</h2>
                  </div>
                  <p className="text-xs text-[var(--cs-text-muted)] mt-1">
                    از تولید نسخه‌های لوکس و کالکتور بردگیم حمایت کنید و با پرداخت اقساطی یا کارت‌به‌کارت مستقیم سهیم شوید.
                  </p>
                </div>

                {/* Filter Pills */}
                <div className="flex items-center gap-1.5 sm:gap-2 bg-[var(--cs-surface)] p-1.5 rounded-2xl border border-[var(--cn-200)]/70 dark:border-white/5 text-xs overflow-x-auto">
                  <button
                    onClick={() => setCampaignFilter('all')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 ${
                      campaignFilter === 'all'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    همه کمپین‌ها
                  </button>
                  <button
                    onClick={() => setCampaignFilter('active')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 ${
                      campaignFilter === 'active'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    در حال جمع‌آوری
                  </button>
                  <button
                    onClick={() => setCampaignFilter('ending')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 ${
                      campaignFilter === 'ending'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    روزهای پایانی
                  </button>
                  <button
                    onClick={() => setCampaignFilter('funded')}
                    className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 ${
                      campaignFilter === 'funded'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    تکمیل ظرفیت ۱۰۰٪
                  </button>
                </div>
              </div>

              {/* Kickstarter Cards — one compact card per row */}
              <div className="grid grid-cols-1 gap-3 sm:gap-4">
                {filteredCampaigns.length > 0 ? (
                  filteredCampaigns.map((camp) => (
                    <KickstarterCard
                      key={camp.id}
                      campaign={camp}
                      onSelect={handleSelectCampaign}
                    />
                  ))
                ) : (
                  <div className="text-center py-20 bg-[var(--cs-surface)] rounded-3xl border border-[var(--cn-200)]/70 dark:border-white/5 p-8">
                    <PackageX className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                    <h3 className="text-lg font-bold text-[var(--cs-text)]">داده‌ای یافت نشد</h3>
                    <p className="text-xs text-[var(--cs-text-muted)] mt-2">
                      {dbError
                        ? 'خطا در برقراری ارتباط با پایگاه داده. لطفاً اتصال دیتابیس در Coolify را بررسی کنید.'
                        : 'در حال حاضر هیچ کمپین فعالی ثبت نشده است.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* VIEW 11: Homepage Landing with Interactive Graphic Grid */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12 animate-in fade-in py-4 sm:py-6">

            {/* Mobile Category Quick Bar */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
              <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2.5 py-1 rounded-xl shrink-0">
                دسته‌بندی‌ها:
              </span>
              {[
                { name: 'همه بازی‌ها', tab: 'games' },
                { name: 'پیش‌خریدها', tab: 'kickstarter' },
                { name: 'استراتژیک', tab: 'games' },
                { name: 'دورهمی و پارتی', tab: 'games' },
                { name: 'کارت‌بازی', tab: 'games' },
                { name: 'محاسبه‌گر کاور', modal: true },
                { name: 'موسیقی زمینه', tab: 'music' },
              ].map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    if (item.modal && games[0]) {
                      setSleeveAdvisorGame(games[0]);
                    } else if (item.tab) {
                      handleNavClick(item.tab as any);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl shrink-0 bg-[var(--cs-surface)] border border-[var(--cn-200)]/70 dark:border-white/5 text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-300 hover:border-violet-500/40 text-xs font-bold transition-all shadow-xs"
                >
                  {item.name}
                </button>
              ))}
            </div>

            {/* Bento Graphic Grid Navigation Hub */}
            <HomeGraphicGrid
              onNavigate={handleNavClick}
              onOpenSleeveAdvisor={(g) => setSleeveAdvisorGame(g)}
              games={games}
              campaigns={campaigns}
            />

            {/* Featured Hero Campaign */}
            {heroCampaign && (
              <div className="pt-6 border-t border-[var(--cn-200)]/60 dark:border-white/5">
                <KickstarterHero
                  campaign={heroCampaign}
                  onViewCampaign={handleSelectCampaign}
                  onQuickPledge={(c) => handlePledgeCampaign(c, c.tiers[0])}
                />
              </div>
            )}

            {/* In-Stock Store Highlights */}
            <div className="pt-6 border-t border-[var(--cn-200)]/60 dark:border-white/5 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Layers className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                    <h2 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">بازی‌های موجود در انبار (تحویل فوری)</h2>
                  </div>
                  <p className="text-xs text-[var(--cs-text-muted)] mt-1">
                    نسخه‌های چاپ‌شده و موجود در انبار با قابلیت ارسال فوری پست پیشتاز و تسویه با کارت یا کیف‌پول.
                  </p>
                </div>

                {games.length > 0 && (
                  <button
                    onClick={() => handleNavClick('games')}
                    className="text-xs text-violet-600 dark:text-violet-400 font-bold hover:underline"
                  >
                    مشاهده تمام {games.length} بازی ←
                  </button>
                )}
              </div>

              {homeShowcaseGames.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
                  {homeShowcaseGames.map((game) => (
                    <GameCard
                      key={game.id}
                      game={game}
                      onSelect={handleSelectGame}
                      onOpenSleeveAdvisor={(g) => setSleeveAdvisorGame(g)}
                      onAddToCart={(g) => handleAddGameToCart(g)}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 bg-[var(--cs-surface)] rounded-3xl border border-white/5 p-6">
                  <PackageX className="w-10 h-10 text-gray-500 mx-auto mb-2" />
                  <h3 className="text-base font-bold text-gray-200">داده‌ای یافت نشد</h3>
                  <p className="text-xs text-gray-400 mt-1">
                    {dbError
                      ? 'خطا در برقراری ارتباط با پایگاه داده. لطفاً اتصال دیتابیس را بررسی کنید.'
                      : 'در حال حاضر هیچ محصولی موجود نیست.'}
                  </p>
                </div>
              )}
            </div>

          </div>
        )}

      </main>

      {/* Sleeve Calculator Modal */}
      {sleeveAdvisorGame && (
        <SleeveCalculatorModal
          isOpen={true}
          onClose={() => setSleeveAdvisorGame(null)}
          game={sleeveAdvisorGame}
          onAddSleevesToCart={(game, sleeves) => handleAddSleevesFromModal(game, sleeves)}
        />
      )}

      {/* Cart Drawer Panel */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          router.push('/checkout');
        }}
        couponCode={couponCode}
        setCouponCode={setCouponCode}
        discountAmount={discountAmount}
        onApplyCoupon={handleApplyCoupon}
      />

      {/* Comprehensive Footer */}
      <Footer
        onNavigate={handleNavClick}
        onSelectCampaign={handleSelectCampaign}
      />

      {/* Fixed Mobile Bottom Navigation Bar (5 Items: خانه - پیش‌خرید - پنل کاربری - فروشگاه - ناشران) */}
      <MobileBottomNav
        activeTab={activeTab}
        onNavigate={handleNavClick}
        user={currentUser}
      />

    </div>
  );
}
