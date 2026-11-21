'use client';
import { SearchResults } from './components/SearchResults';

import { CatalogImage } from '@/src/components/CatalogImage';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  Flame,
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
  CampaignTier,
  ProductPaymentGateway,
  SelectedAddon,
  InstallmentPlanConfig
} from './types';

import { useAuth, readStoredAccessToken } from './context/AuthContext';

import {
  formatToman,
  formatNumberFa,
  calculateInstallmentBreakdown,
  getDaysLeft,
  mechanismLabelFa,
  categoryLabelFa
} from './lib/utils';

import { cashPlan, usePaymentPlans } from './lib/payment-plans';

// Components
import { Navbar } from './components/Navbar';
import { KickstarterHero } from './components/KickstarterHero';
import { KickstarterCard } from './components/KickstarterCard';
import { GameCard } from './components/GameCard';
import { CampaignDetailView } from './components/CampaignDetailView';
import { GameDetailView } from './components/GameDetailView';
import { VendorDetailView } from './components/VendorDetailView';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { ConnectedCheckoutProvider } from '../app/design-preview/live/connected-commerce';
import { PreviewStoreProvider } from '../app/design-preview/live/store-context';
import { OrdersTrackerView } from './components/OrdersTrackerView';
import { OrderDetailView } from './components/OrderDetailView';
import { VendorAdminDashboard } from './components/VendorAdminDashboard';
import { UserProfileDashboard } from './components/UserProfileDashboard';
import { AuthForm } from './components/AuthForm';
import { HomeGraphicGrid } from './components/HomeGraphicGrid';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Footer } from './components/Footer';
import { StorefrontLoading, StorefrontNavProgress } from './components/StorefrontLoading';
import type { StorefrontCatalog } from './lib/catalog-data';
import { StoreLink, StoreLinkPrefix } from './components/StoreLink';
import { catalogPath, navPath, categorySlug } from './lib/storefront-paths';

export type StorefrontView =
  | 'home'
  | 'kickstarter'
  | 'games'
  | 'shop'
  | 'vendors'
  | 'orders'
  | 'admin'
  | 'profile'
  | 'checkout';

export interface StorefrontRoute {
  view: StorefrontView;
  campaignSlug?: string;
  gameSlug?: string;
  vendorSlug?: string;
  category?: string;
  search?: string;
  searchFilter?: import('./lib/search-client').SearchFilter;
  searchPage?: number;
  /** `/orders/[id]` — the customer's own order detail page. */
  orderId?: string;
}

interface AppProps {
  storefrontBasePath?: string;
  children?: React.ReactNode;
  designPreview?: boolean;
  route?: StorefrontRoute;
  initialCatalog?: StorefrontCatalog;
  initialGame?: BoardGame;
  initialReviews?: import('./lib/reviews').InitialReviews;
  breadcrumbs?: Array<{ name: string; path: string }>;
}

const CART_STORAGE_KEY = 'onito-storefront-cart-v1';

/**
 * The user object components receive when nobody is signed in. It is empty on
 * purpose: the previous `defaultGuest` ("مهمان", id "guest") surfaced in the
 * header as a fake account with a ۰ تومان wallet and a "#guest" id, which read
 * as real data. Signed-out UI must branch on `isAuthenticated` instead.
 */
const SIGNED_OUT_USER: User = {
  id: '',
  phone: '',
  displayName: '',
  username: '',
  role: 'user' as const,
  addresses: [],
  createdAt: '',
};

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

export default function App({ children, designPreview = false, storefrontBasePath = '/design-preview', route = { view: 'home' }, initialCatalog, initialGame, initialReviews, breadcrumbs }: AppProps) {
  const router = useRouter();

  // App-wide data (initialized empty - fetched from database)
  const [campaigns, setCampaigns] = useState<KickstarterCampaign[]>(initialCatalog?.campaigns ?? []);
  const [games, setGames] = useState<BoardGame[]>(initialCatalog?.games ?? []);
  const [vendors, setVendors] = useState<Vendor[]>(initialCatalog?.vendors ?? []);
  const [orders, setOrders] = useState<Order[]>([]);
  const [isOrdersLoading, setIsOrdersLoading] = useState<boolean>(false);
  const [ordersError, setOrdersError] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(!initialCatalog);
  const [dbError, setDbError] = useState<boolean>(false);

  // Route-change feedback. `push()` is the only way this screen navigates, so
  // every entry point (nav tabs, cards, order links, checkout) gets the same
  // immediate acknowledgement; the pathname change is what ends it.
  const pathname = usePathname();
  const [isNavigating, setIsNavigating] = useState(false);
  const push = useCallback(
    (href: string) => {
      setIsNavigating(true);
      router.push(designPreview && storefrontBasePath && href.startsWith('/') && !href.startsWith(storefrontBasePath) ? `${storefrontBasePath}${href === '/' ? '' : href}` : href);
    },
    [router, designPreview, storefrontBasePath],
  );
  useEffect(() => {
    setIsNavigating(false);
  }, [pathname]);
  const { user: authUser, tokens, isAuthenticated, logout, refreshSession } = useAuth();
  const [displayUser, setDisplayUser] = useState<User>(SIGNED_OUT_USER);
  // Sync displayUser when auth state changes
  useEffect(() => {
    setDisplayUser(authUser ?? SIGNED_OUT_USER);
  }, [authUser]);
  const currentUser = displayUser;
  const setCurrentUser = setDisplayUser;

  // Cart & Commerce. Route transitions remount the page component, so the cart
  // is persisted locally while the user moves through App Router pages.
  const [cart, setCart] = useState<CartItem[]>([]);
  const [hasRestoredCart, setHasRestoredCart] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);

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

  // A cart persisted by an older build has no `cashbackPercent` on its lines,
  // so the drawer and the checkout could show no cashback for it. Fill the rate
  // in from the loaded catalog (products and campaigns both carry the effective
  // rate the backend advertises) instead of dropping the customer's cart — and
  // when the catalog itself changes the refreshed rate follows.
  //
  // The same pass fills the pre-discount price of a legacy line, but ONLY when
  // the catalog still shows a discount against that line's own stored unit price:
  // the unit price was frozen when the line was added, so pairing it with
  // today's original price could advertise a saving the line never had.
  useEffect(() => {
    if (!hasRestoredCart) return;
    setCart(prev => {
      let changed = false;
      const next = prev.map(item => {
        const game = games.find(g => g.id === item.gameId);
        const campaign = campaigns.find(
          c => c.id === item.campaignId || c.productId === item.gameId || (item.isKickstarter && c.id === item.gameId)
        );
        const patch: Partial<CartItem> = {};

        // Older carts sometimes stored the campaign id as the product id.
        if (item.isKickstarter && campaign?.id === item.gameId) {
          const productId = campaign.productId || campaign.game?.id || campaign.gameId;
          if (productId) {
            patch.gameId = productId;
            patch.campaignId = campaign.id;
          }
        }

        if (item.cashbackPercent == null) {
          const rate =
            game?.cashbackPercent ??
            campaign?.cashbackPercent ??
            campaign?.game?.cashbackPercent;
          if (rate != null) patch.cashbackPercent = rate;
        }

        if (item.originalUnitPriceToman == null) {
          const original =
            campaign?.game?.originalPriceToman ??
            game?.originalPriceToman ??
            (item.isKickstarter
              ? campaign?.tiers?.find(t => t.id === item.tierId)?.originalPriceToman
              : undefined);
          if (original && original > item.unitPriceToman) {
            patch.originalUnitPriceToman = original;
          }
        }

        if (Object.keys(patch).length === 0) return item;
        changed = true;
        return { ...item, ...patch };
      });
      return changed ? next : prev;
    });
  }, [hasRestoredCart, games, campaigns]);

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
  // A product whose campaign is LIVE is not in the ready-product list (it is
  // sold as its pre-order), so a direct link to its page cannot be resolved
  // from `games`. It is fetched on demand and kept in its own slot: appending it
  // to `games` would put it back into the shop grid, which is exactly what a
  // live pre-order must not do.
  const [directGame, setDirectGame] = useState<BoardGame | null>(initialGame ?? null);
  useEffect(() => {
    if (initialGame) { setDirectGame(initialGame); return; }
    if (!route.gameSlug || isLoading) return;
    const inList = games.some(
      (game) => game.slug === route.gameSlug || game.id === route.gameSlug
    );
    if (inList) {
      setDirectGame(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/games/${encodeURIComponent(route.gameSlug)}`)
      .then((res) => res.json())
      .then((res) => {
        if (cancelled) return;
        setDirectGame(res?.success && res.data && (!designPreview || !res.demo) ? (res.data as BoardGame) : null);
      })
      .catch(() => {
        if (!cancelled) setDirectGame(null);
      });
    return () => {
      cancelled = true;
    };
  }, [route.gameSlug, games, isLoading, initialGame]);

  const selectedGameId = useMemo(() => {
    if (!route.gameSlug) return null;
    const listed = games.find(
      (game) => game.slug === route.gameSlug || game.id === route.gameSlug
    );
    if (listed) return listed.id;
    return directGame &&
      (directGame.slug === route.gameSlug || directGame.id === route.gameSlug)
      ? directGame.id
      : null;
  }, [games, directGame, route.gameSlug]);
  const selectedVendorId = useMemo(() => {
    if (!route.vendorSlug) return null;
    return vendors.find((vendor) => vendor.slug === route.vendorSlug || vendor.id === route.vendorSlug)?.id || null;
  }, [vendors, route.vendorSlug]);
  const isCheckingOut = routeView === 'checkout';

  // Modals & Popups
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  // Installment plans come from the backend (`payment_plans`) so the cart always
  // carries the id the API validates and the schedule it will actually create.
  const { plans: paymentPlans } = usePaymentPlans();

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(route.category ?? 'همه');
  const [selectedMechanism, setSelectedMechanism] = useState<string>('همه');
  const [campaignFilter, setCampaignFilter] = useState<'all' | 'active' | 'ending' | 'funded'>('all');
  const [sortBy, setSortBy] = useState<'bgg' | 'priceAsc' | 'priceDesc' | 'newest'>('bgg');

  /**
   * GET /api/orders with ONE automatic token refresh on 401.
   *
   * Access tokens live 15 minutes while refresh tokens live 7 days. Without the
   * retry, a customer who had been browsing the orders page for a while got a
   * 401 from every authenticated call — the mapped list came back empty and the
   * screen looked like the orders (and the receipts on them) had vanished until
   * the page was reloaded. Returns null when the request could not be completed,
   * so callers keep whatever they already have on screen.
   */
  const fetchOrdersFromServer = useCallback(async (): Promise<Order[] | null> => {
    const call = async (token?: string) => {
      if (!token) return null;
      const res = await fetch('/api/orders', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => null);
      return { status: res.status, body };
    };

    try {
      let attempt = await call(tokens?.accessToken);
      if (attempt?.status === 401 && (await refreshSession())) {
        attempt = await call(readStoredAccessToken());
      }
      if (attempt?.status && attempt.body?.success && Array.isArray(attempt.body.data)) {
        return attempt.body.data as Order[];
      }
      return null;
    } catch {
      return null;
    }
  }, [tokens, refreshSession]);

  // Load from API on mount — catalog via the in-memory cache (instant paint on
  // navigation), orders always fresh (user-scoped, must not be cached).
  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      const cached = initialCatalog ?? (designPreview ? null : catalogCache.data);
      const isFresh = !!initialCatalog || (!!cached && Date.now() - catalogCache.at < CATALOG_CACHE_TTL_MS);
      if (cached) {
        setCampaigns(cached.campaigns);
        setGames(cached.games);
        setVendors(cached.vendors);
      }
      setIsLoading(!isFresh);
      if (tokens?.accessToken) setIsOrdersLoading(true);

      try {
        const fetchOrdersPromise = tokens?.accessToken
          ? fetchOrdersFromServer().then((data) => ({ ok: data !== null, data: data ?? [] }))
          : Promise.resolve(null);

        const [cRes, gRes, vRes, oRes] = await Promise.allSettled([
          fetch('/api/campaigns').then(r => r.json()),
          fetch('/api/games').then(r => r.json()),
          fetch('/api/vendors').then(r => r.json()),
          fetchOrdersPromise,
        ]);
        if (cancelled) return;

        let hasDbError = false;
        const next: Partial<NonNullable<typeof catalogCache.data>> = {};

        if (cRes.status === 'fulfilled' && cRes.value?.success && (!designPreview || !cRes.value.demo)) {
          next.campaigns = cRes.value.data || [];
        } else {
          hasDbError = true;
        }

        if (gRes.status === 'fulfilled' && gRes.value?.success && (!designPreview || !gRes.value.demo)) {
          next.games = gRes.value.data || [];
        } else {
          hasDbError = true;
        }

        if (vRes.status === 'fulfilled' && vRes.value?.success && (!designPreview || !vRes.value.demo)) {
          next.vendors = vRes.value.data || [];
        } else {
          hasDbError = true;
        }

        if (oRes.status === 'fulfilled' && oRes.value?.ok) {
          setOrders(oRes.value.data);
          setOrdersError(false);
        } else if (!tokens?.accessToken) {
          // Explicitly signed out — clear order state.
          setOrders([]);
          setOrdersError(false);
        } else if (oRes.status === 'fulfilled' || oRes.status === 'rejected') {
          // The list could not be read. Keep whatever is on screen (an older
          // fetch may still hold it) and let the orders page offer a retry
          // instead of silently rendering "no orders".
          setOrdersError(true);
        }

        if (next.campaigns || next.games || next.vendors) {
          const merged = { campaigns: [], games: [], vendors: [], ...cached, ...next } as NonNullable<typeof catalogCache.data>;
          catalogCache = { at: Date.now(), data: merged };
          setCampaigns(merged.campaigns);
          setGames(merged.games);
          setVendors(merged.vendors);
        }

        // With a cached copy on screen, a failed refresh must not blank the UI.
        setDbError(hasDbError && !cached);
      } catch (e) {
        console.error('Error loading data from database', e);
        if (!cached) {
          setCampaigns([]);
          setGames([]);
          setVendors([]);
          setDbError(true);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          setIsOrdersLoading(false);
        }
      }
    }
    loadData();
    return () => { cancelled = true; };
  }, [tokens, fetchOrdersFromServer, initialCatalog]);

  // Revisit/focus must pick up cancellations made by staff while the customer
  // was browsing. The initial catalog load alone kept old orders actionable.
  useEffect(() => {
    if (!isAuthenticated || (activeTab !== 'orders' && activeTab !== 'profile')) return;
    let cancelled = false;
    const refresh = async () => {
      const data = await fetchOrdersFromServer();
      if (cancelled) return;
      if (data) {
        setOrders(data);
        setOrdersError(false);
      } else {
        setOrdersError(true);
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
    };
  }, [activeTab, isAuthenticated, fetchOrdersFromServer]);

  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Handle Cart Operations
  const handleAddGameToCart = (
    game: BoardGame,
    selectedEdition?: GameEdition,
    selectedPlan?: InstallmentPlanConfig,
    quantity = 1,
    selectedAddons: SelectedAddon[] = [],
    paymentMethod?: import('./types').StorePaymentMethod,
  ) => {
    // Sold-out tracked games must never enter the cart (the card/detail buttons
    // are disabled too — this is the last line of defense; the backend order
    // check remains the real gate).
    if (!game.inStock) {
      showToast(`«${game.titleFa}» موجود نیست و قابل سفارش نیست.`, 'error');
      return;
    }
    // «به‌زودی» products are announced in the store, not released yet. The
    // card and detail page disable their button, but a stale card or a saved
    // cart action can still reach this handler — refuse it here too.
    if (game.isComingSoon) {
      showToast(`«${game.titleFa}» به‌زودی عرضه می‌شود و فعلاً قابل سفارش نیست.`, 'error');
      return;
    }
    const edition = selectedEdition || game.editions.find(e => e.inStock) || game.editions[0];
    if (edition && !edition.inStock) { showToast('نسخهٔ انتخاب‌شده موجود نیست.', 'error'); return; }
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;
    const inCart = cart.filter(i => i.gameId === game.id).reduce((sum, i) => sum + i.quantity, 0);
    if (game.stockCount !== undefined && inCart + quantity > game.stockCount) { showToast('تعداد انتخاب‌شده بیشتر از موجودی بازی است.', 'error'); return; }
    const unitPrice = game.priceToman + (edition?.priceModifierToman || 0);
    const isInstallment = !!selectedPlan && selectedPlan.installmentCount > 1;
    const planId = isInstallment ? selectedPlan!.id : '';
    const preferredGateway = paymentMethod === 'card_to_card' ? undefined : paymentMethod;

    const addonsTotal = selectedAddons.reduce((sum, addon) => sum + addon.priceToman, 0);
    const addonKey = (addons: SelectedAddon[] = []) => addons.map(addon => addon.addonId).sort().join('|');
    // Different add-on selections must stay on separate cart lines.
    const existingIndex = cart.findIndex(
      item =>
        item.gameId === game.id &&
        item.editionId === edition?.id &&
        (item.selectedInstallmentPlanId || '') === planId &&
        addonKey(item.selectedAddons) === addonKey(selectedAddons)
    );

    if (existingIndex > -1) {
      const updated = [...cart];
      const existing = updated[existingIndex];
      updated[existingIndex] = {
        ...existing, quantity: existing.quantity + quantity,
        ...(paymentMethod && { preferredGateway }),
      };
      setCart(updated);
    } else {
      const breakdown = isInstallment
        ? calculateInstallmentBreakdown(unitPrice * quantity + addonsTotal, selectedPlan!)
        : undefined;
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
        selectedAddons,
        addonsTotalPriceToman: addonsTotal,
        // The rate comes from the public catalog, i.e. exactly what the server
        // will snapshot for this line at order time.
        cashbackPercent: game.cashbackPercent ?? 0,
        // The price this line is discounted from — stamped together with the
        // price above, so the advertised saving and the charge can never
        // describe two different offers after the admin edits the product.
        originalUnitPriceToman:
          game.originalPriceToman && game.originalPriceToman > game.priceToman
            ? game.originalPriceToman + (edition?.priceModifierToman || 0)
            : undefined,
        quantity,
        preferredGateway,
        ...(isInstallment && selectedPlan && breakdown
          ? {
              selectedInstallmentPlanId: selectedPlan.id,
              selectedInstallmentPlanTitle: selectedPlan.title,
              advancePayableTodayToman: breakdown.advancePayableTodayToman,
              totalPayableToman: breakdown.totalPayableToman,
              installmentStages: breakdown.stages,
              installmentPlan: selectedPlan
            }
          : {})
      };
      setCart(prev => [...prev, newItem]);
    }

    showToast(
      isInstallment
        ? `بازی «${game.titleFa}» با ${selectedPlan!.title} به سبد خرید اضافه شد! 🎲`
        : `بازی «${game.titleFa}» به سبد خرید اضافه شد! 🎲`
    );
    setIsCartOpen(true);
  };

  const handlePledgeCampaign = (
    campaign: KickstarterCampaign,
    tier: CampaignTier,
    preferredGateway?: ProductPaymentGateway,
  ) => {
    const newItem: CartItem = {
      id: `pledge_${Date.now()}`,
      // The line must carry the LINKED PRODUCT's id, not the campaign's: the
      // order, the stock and the coupon engine all resolve an item through the
      // product. A campaign id here made any discount code reject the whole
      // cart («محصول نامعتبر») and pointed the order at a non-existent product.
      // The public campaign payload now always embeds the product (`game`) and
      // its id (`productId`), so the fallback chain ends at the campaign id only
      // for a legacy payload.
      gameId: campaign.productId || campaign.game?.id || campaign.gameId || campaign.id,
      gameTitleFa: campaign.titleFa,
      gameTitleEn: campaign.titleEn,
      coverImage: tier.thumbnail || campaign.heroBanner,
      vendorId: campaign.vendorId,
      vendorName: campaign.vendor?.nameFa || 'مستفیل',
      isKickstarter: true,
      campaignId: campaign.id,
      preferredGateway,
      tierId: tier.id,
      tierTitle: tier.titleFa,
      // The orders API prices a tier line from `campaign_tiers.price_toman`, so
      // that is the number that must be shown (pledgeAmountToman is metadata).
      unitPriceToman: tier.priceToman,
      // Cashback is the linked PRODUCT's rate, which the public payload pins.
      cashbackPercent:
        campaign.cashbackPercent ?? campaign.game?.cashbackPercent ?? 0,
      // The tier's own original price: the server snapshots the tier's, not the
      // product's, exactly as it prices the line from the tier.
      originalUnitPriceToman: (() => {
        const sold = tier.priceToman;
        const original = tier.originalPriceToman ?? campaign.game?.originalPriceToman;
        return original && original > sold ? original : undefined;
      })(),
      quantity: 1
    };

    setCart(prev => [...prev, newItem]);
    showToast(`پیش‌خرید «${tier.titleFa}» به سبد افزوده شد! ⭐`);
    setIsCartOpen(true);
  };

  const handlePreorderProduct = (
    campaign: KickstarterCampaign,
    selectedAddons: SelectedAddon[],
    selectedPlan: InstallmentPlanConfig,
    quantity: number = 1,
    preferredGateway?: ProductPaymentGateway,
  ) => {
    // A campaign line is priced server-side from the PRODUCT row (the order
    // carries campaignId, not a tier), so the price shown must be the product's
    // own price — campaign payload fields like basePriceToman are display copy.
    const basePrice =
      campaign.game?.priceToman ??
      campaign.basePriceToman ??
      0;
    const addonsTotal = selectedAddons.reduce((sum, a) => sum + a.priceToman, 0);
    // CartItem stores per-unit installment values; quantity is applied by the
    // cart/checkout calculation so it is not multiplied twice.
    const totalItemBase = basePrice + addonsTotal;
    const plan = preferredGateway ? cashPlan() : selectedPlan;
    const breakdown = calculateInstallmentBreakdown(totalItemBase, plan);

    const newItem: CartItem = {
      id: `preorder_${campaign.id}_${Date.now()}`,
      // Same rule as a tier pledge: the product id identifies the line.
      gameId: campaign.productId || campaign.game?.id || campaign.gameId || campaign.id,
      gameTitleFa: campaign.titleFa,
      gameTitleEn: campaign.titleEn,
      coverImage: campaign.heroBanner,
      vendorId: campaign.vendorId,
      vendorName: campaign.vendor?.nameFa || 'مستفیل',
      isKickstarter: true,
      campaignId: campaign.id,
      preferredGateway,
      unitPriceToman: basePrice,
      selectedAddons,
      addonsTotalPriceToman: addonsTotal,
      selectedInstallmentPlanId: plan.id,
      selectedInstallmentPlanTitle: plan.title,
      advancePayableTodayToman: breakdown.advancePayableTodayToman,
      totalPayableToman: breakdown.totalPayableToman,
      installmentStages: breakdown.stages,
      installmentPlan: plan,
      cashbackPercent:
        campaign.cashbackPercent ?? campaign.game?.cashbackPercent ?? 0,
      // Priced from the PRODUCT row, so the discount is the product's too.
      originalUnitPriceToman:
        campaign.game?.originalPriceToman && campaign.game.originalPriceToman > basePrice
          ? campaign.game.originalPriceToman
          : undefined,
      quantity
    };

    setCart(prev => [...prev, newItem]);
    showToast(`پیش‌خرید «${campaign.titleFa}» به سبد افزوده شد! 🎲`);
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

  // Coupon validation lives on the checkout page (CheckoutView): the code is
  // always priced against the exact cart that will be ordered, so its discount
  // can no longer be lost or go stale between the drawer and payment.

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
          else setOrders(prev => [newOrder, ...prev]);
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
    if (!designPreview) push('/orders');
  };

  /**
   * Re-read the customer's orders from the API. Every review action below ends
   * here, so the screen shows what the server actually recorded instead of a
   * locally patched status.
   */
  const refreshOrders = async (): Promise<Order[] | null> => {
    const data = await fetchOrdersFromServer();
    if (data) {
      setOrders(data);
      setOrdersError(false);
      return data;
    }
    setOrdersError(true);
    return null;
  };

  // Receipt review is a SERVER decision. These handlers used to patch the order
  // in React state and toast "تایید شد" while the backend never heard about it —
  // the review permission (`payments.verify`) and the publisher isolation live
  // in the API, so the storefront must call it and then show server truth.
  const reviewPost = async (url: string, payload: Record<string, unknown>, okMessage: string) => {
    if (!tokens?.accessToken) {
      showToast('برای بررسی رسید ابتدا وارد حساب شوید.', 'error');
      return;
    }
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        showToast(body?.message || 'ثبت تصمیم در سرور انجام نشد.', 'error');
        return;
      }
      showToast(okMessage);
      await refreshOrders();
    } catch {
      showToast('ارتباط با سرور برقرار نشد؛ تصمیم ثبت نشد.', 'error');
    }
  };

  const handleApproveReceipt = (orderId: string) => {
    void reviewPost(
      `/api/orders/${orderId}/verify-receipt`,
      { action: 'approve' },
      'فیش واریزی در سرور تأیید شد ✅',
    );
  };

  const handleRejectReceipt = (orderId: string, reason: string) => {
    void reviewPost(
      `/api/orders/${orderId}/verify-receipt`,
      { action: 'reject', reason },
      'فیش واریزی در سرور رد شد.',
    );
  };

  const handleApproveInstallmentReceipt = (installmentId: string) => {
    void reviewPost(
      `/api/installments/${installmentId}/verify`,
      { action: 'approve' },
      'قسط در سرور تأیید و پرداخت‌شده ثبت شد ✅',
    );
  };

  const handleRejectInstallmentReceipt = (installmentId: string, reason: string) => {
    void reviewPost(
      `/api/installments/${installmentId}/verify`,
      { action: 'reject', reason },
      'قسط در سرور رد شد.',
    );
  };

  // There are deliberately NO local wallet handlers: a wallet balance only ever
  // changes on the server (admin/finance credit, or an order settling from it).
  // The previous approve/reject pair credited `user.wallet` in React state
  // alone — money that existed nowhere — and offered customers a self-service
  // top-up the backend does not support.

  /**
   * Submit a card-to-card receipt and report what the SERVER decided.
   *
   * This used to be fire-and-forget: the receipt was patched into React state,
   * the success toast fired before the response arrived, and a rejected upload
   * (or a missing installment id) still left the screen announcing an uploaded
   * receipt — which is exactly the receipt the customer saw "disappear" after a
   * refresh. Callers now await this, keep their dialog open with the server's
   * own message on failure, and only see success states the backend confirmed.
   */
  const submitReceipt = async (
    orderId: string,
    receiptData: {
      receiptImageUrl: string;
      installmentNumber?: number;
      cartItemId?: string;
    }
  ): Promise<{ ok: boolean; message: string }> => {
    if (!tokens?.accessToken) {
      return { ok: false, message: 'برای ثبت رسید ابتدا وارد حساب کاربری خود شوید.' };
    }

    const findInstallmentId = (list: Order[] | null): string | undefined => {
      const order = list?.find((o) => o.id === orderId);
      return order?.installmentSchedule?.find(
        (i) =>
          i.installmentNumber === receiptData.installmentNumber &&
          (!receiptData.cartItemId || !i.cartItemId || i.cartItemId === receiptData.cartItemId)
      )?.id;
    };

    // A receipt for a specific installment MUST reach the installments module
    // (POST /api/v1/installments/:id/pay); the order receipt endpoint would
    // attach it to the order-level payment instead.
    let installmentId: string | undefined;
    if (receiptData.installmentNumber !== undefined) {
      installmentId = findInstallmentId(orders);
      if (!installmentId) {
        // The schedule may not be in memory (deep link, or a list that failed to
        // load). Re-read it once instead of attaching the receipt to the wrong
        // payment — or claiming it was sent when nothing was.
        installmentId = findInstallmentId(await refreshOrders());
      }
      if (!installmentId) {
        return {
          ok: false,
          message: 'قسط مورد نظر در سرور پیدا نشد؛ لطفاً صفحه را دوباره بارگذاری کنید.',
        };
      }
    }

    const url = installmentId
      ? `/api/installments/${installmentId}/pay`
      : `/api/orders/${orderId}/upload-receipt`;
    const payload = JSON.stringify({ receiptImageUrl: receiptData.receiptImageUrl });
    const post = (token: string) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: payload,
      });

    try {
      let res = await post(tokens.accessToken);
      if (res.status === 401) {
        // The 15-minute access token expired while the page stayed open. Rotate
        // once and retry instead of reporting a failure the server never made.
        const rotated = await refreshSession();
        const retryToken = rotated ? readStoredAccessToken() : undefined;
        if (retryToken) res = await post(retryToken);
      }

      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        // Staff may have cancelled the order since this form was opened.
        // Refresh rejected actions too, so its old payment buttons disappear.
        if (res.status === 400 || res.status === 404) await refreshOrders();
        return {
          ok: false,
          message:
            body?.message ||
            (res.status === 401
              ? 'نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.'
              : installmentId
                ? 'ارسال رسید قسط ناموفق بود.'
                : 'ارسال رسید سفارش ناموفق بود.'),
        };
      }

      // Server truth, not a guess: the list is re-read so the row on screen is
      // the row the backend recorded. If the re-read fails, patch just this
      // submission so the confirmed upload stays visible.
      const fresh = await refreshOrders();
      if (!fresh) {
        setOrders((prev) =>
          prev.map((o) => {
            if (o.id !== orderId) return o;
            if (receiptData.installmentNumber !== undefined) {
              const matchesLine = (lineItemId?: string) =>
                !receiptData.cartItemId || !lineItemId || lineItemId === receiptData.cartItemId;
              return {
                ...o,
                installmentSchedule: o.installmentSchedule?.map((inst) =>
                  inst.installmentNumber === receiptData.installmentNumber && matchesLine(inst.cartItemId)
                    ? { ...inst, status: 'under_review' as const, receiptImageUrl: receiptData.receiptImageUrl }
                    : inst
                ),
                installmentStages: o.installmentStages?.map((stage) =>
                  stage.stageNumber === receiptData.installmentNumber && matchesLine(stage.cartItemId)
                    ? { ...stage, status: 'under_review' as const, receiptImageUrl: receiptData.receiptImageUrl }
                    : stage
                ),
              };
            }
            return {
              ...o,
              paymentStatus: 'receipt_uploaded' as const,
              status: 'receipt_uploaded',
              cardToCardDetails: {
                ...o.cardToCardDetails,
                vendorId: o.cardToCardDetails?.vendorId || o.items[0]?.vendorId || '',
                vendorName: o.cardToCardDetails?.vendorName || o.items[0]?.vendorName || 'فروشگاه',
                bankName: o.cardToCardDetails?.bankName || 'بانک',
                cardNumber: o.cardToCardDetails?.cardNumber || '',
                shebaNumber: o.cardToCardDetails?.shebaNumber || '',
                accountHolder: o.cardToCardDetails?.accountHolder || '',
                receiptImageUrl: receiptData.receiptImageUrl,
              },
            };
          })
        );
      }

      showToast('رسید بانکی ثبت شد و برای بررسی کارشناس مالی ارسال گردید. 📄');
      return {
        ok: true,
        message: 'رسید ثبت شد و در حال بررسی است؛ لطفاً منتظر بمانید.',
      };
    } catch {
      return { ok: false, message: 'ارتباط با سرور برقرار نشد؛ رسید در سیستم ثبت نشد.' };
    }
  };

  // App Router navigation. Each destination has a matching app/**/page.tsx
  // file, so URLs, refreshes, and browser history all resolve correctly.
  const handleNavClick = (tab: 'kickstarter' | 'games' | 'vendors' | 'orders' | 'admin' | 'profile' | 'shop' | 'home') => {
    const paths = {
      home: '/',
      kickstarter: '/kickstarter',
      games: '/shop',
      shop: '/shop',
      vendors: '/vendors',
      orders: '/orders',
      admin: '/admin',
      profile: '/profile',
    } as const;

    push(paths[tab]);
  };

  const handleSelectCampaign = (campaignId: string) => {
    const campaign = campaigns.find((candidate) => candidate.id === campaignId);
    push(`/kickstarter/${campaign?.slug || campaignId}`);
  };

  const handleSelectGame = (gameId: string) => {
    const game = games.find((candidate) => candidate.id === gameId);
    push(`/shop/${game?.slug || gameId}`);
  };

  const handleSelectVendor = (vendorId: string) => {
    const vendor = vendors.find((candidate) => candidate.id === vendorId);
    push(`/vendors/${vendor?.slug || vendorId}`);
  };

  // Filtered Games (Store tab) — sold-out games STAY listed and are labelled
  // «ناموجود» by GameCard; only ARCHIVED products disappear (the backend's
  // public catalog already excludes status="archived"). Add-to-cart is
  // blocked per game inside handleAddGameToCart and in the detail view.
  const filteredGames = useMemo(() => {
    return games.filter(g => {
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

  // Shop filter options come from the live catalogue and are labelled in
  // Persian — the chips used to be a hardcoded English list that could drift
  // from the data, and the category <select> compared Persian option values
  // against English API keys, so it never matched anything.
  const hotMechanisms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) for (const m of g.mechanisms || []) counts.set(m, (counts.get(m) || 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 7)
      .map(([key]) => ({ key, label: mechanismLabelFa(key) }));
  }, [games]);

  const categoryOptions = useMemo(() => {
    const keys = new Set<string>();
    for (const g of games) for (const c of g.categories || []) keys.add(c);
    return [...keys].sort().map((key) => ({ key, label: categoryLabelFa(key) }));
  }, [games]);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter(c => {
      if (campaignFilter === 'active') return c.status === 'active';
      if (campaignFilter === 'funded') return c.raisedToman >= c.goalToman;
      // `daysRemaining` is not always present in the API payload — derive the
      // countdown from the real end date instead of filtering everything out.
      if (campaignFilter === 'ending') {
        const left = c.daysRemaining ?? getDaysLeft(c.endDate);
        return left > 0 && left <= 10;
      }
      return true;
    });
  }, [campaigns, campaignFilter]);

  const heroCampaign = campaigns[0] || null;

  // True as soon as anything real is on screen — drives the loading skeleton
  // (see the render below). A warm `catalogCache` keeps this true while a
  // navigation revalidates in the background, so the page never flashes empty.
  const hasCatalog = campaigns.length > 0 || games.length > 0 || vendors.length > 0;

  // Homepage showcase: the first games of the (already sorted) catalog list —
  // sold-out games show their «ناموجود» badge here too; only archived ones are
  // gone entirely (backend catalog filter).
  const homeShowcaseGames = useMemo(
    () => filteredGames.slice(0, 4),
    [filteredGames]
  );

  if (designPreview) {
    const selectedGame = games.find(g => g.id === selectedGameId) ?? directGame;
    const selectedCampaign = campaigns.find(c => c.id === selectedCampaignId);
    return <StoreLinkPrefix.Provider value={storefrontBasePath}><PreviewStoreProvider value={{ games, campaigns, vendors, loading: isLoading, catalogError: dbError, user: currentUser, items: cart, setItems: setCart, cartReady: hasRestoredCart, paymentPlans, addGame: handleAddGameToCart, pledge: handlePledgeCampaign, preorder: handlePreorderProduct, selectedCampaign: selectedCampaign ?? null, selectGame: handleSelectGame, selectCampaign: handleSelectCampaign, selectedGame: selectedGame ?? null, orders, ordersLoading: isOrdersLoading, ordersError, refreshOrders: () => { void refreshOrders(); }, submitReceipt, orderSuccess: handleOrderSuccess, cartOpen: isCartOpen, setCartOpen: setIsCartOpen, toast: toastMessage?.text }}><ConnectedCheckoutProvider>{children}</ConnectedCheckoutProvider></PreviewStoreProvider></StoreLinkPrefix.Provider>;
  }

  return (
    <div className="w-full min-w-0 min-h-screen overflow-x-clip bg-[var(--cs-canvas)] text-[var(--cs-text)] font-sans selection:bg-purple-600 selection:text-white flex flex-col">

      {/* Toast Notification Alert */}
      {toastMessage && (
        <div className={`fixed bottom-20 sm:bottom-6 left-4 sm:left-6 z-50 px-4 sm:px-5 py-3 sm:py-3.5 rounded-2xl shadow-2xl border text-xs sm:text-sm font-bold flex items-center gap-2.5 animate-in slide-in-from-bottom backdrop-blur-xl ${
          toastMessage.type === 'error'
            ? 'bg-rose-950/90 text-rose-200 border-rose-800 shadow-rose-950/30'
            : 'bg-[var(--cs-surface)]/95 text-violet-700 dark:text-violet-300 border-violet-500/30 shadow-violet-950/20'
        }`}>
          {toastMessage.type === 'error' ? (
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          ) : (
            <Sparkles className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Route-change feedback for the whole app */}
      {isNavigating ? <StorefrontNavProgress /> : null}

      {/* Main Top Navigation */}
      <Navbar
        cartCount={cart.reduce((sum, i) => sum + i.quantity, 0)}
        openCart={() => setIsCartOpen(true)}
        onOpenCart={() => setIsCartOpen(true)}
        activeTab={activeTab === 'games' ? 'shop' : activeTab}
        onNavigate={handleNavClick}
        user={currentUser}
        isAuthenticated={isAuthenticated}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onSelectGame={handleSelectGame}
        onSelectCampaign={handleSelectCampaign}
      />

      {/* Main Content Area */}
      <main className="w-full min-w-0 overflow-x-clip flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
        {breadcrumbs && <nav aria-label="مسیر صفحه" className="mx-auto flex max-w-7xl flex-wrap gap-2 px-4 pt-6 text-xs text-[var(--cs-text-muted)]">
          {breadcrumbs.map((item, index) => <span key={item.path}>{index > 0 && <span aria-hidden="true"> / </span>}<StoreLink className="hover:underline" href={item.path}>{item.name}</StoreLink></span>)}
        </nav>}

        {/* Database Connection Error Notice */}
        {dbError && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div className="bg-rose-500/10 dark:bg-rose-950/40 border border-rose-500/30 text-rose-600 dark:text-rose-400 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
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

        {/* Nothing on screen yet: show the skeleton instead of empty-result
            grids, which read as "the store has no products". */}
        {route.search !== undefined ? (
          <SearchResults key={route.search} query={route.search} filter={route.searchFilter} page={route.searchPage} />
        ) : isLoading && !hasCatalog ? (
          <StorefrontLoading label="در حال دریافت محصولات…" />
        ) : isCheckingOut ? (
          <CheckoutView
            items={cart}
            user={currentUser}
            onBack={() => push('/shop')}
            paymentPlans={paymentPlans}
            onOrderSuccess={handleOrderSuccess}
          />
        ) : selectedCampaignId ? (
          /* VIEW 2: Single Kickstarter Campaign View */
          (() => {
            const camp = campaigns.find(c => c.id === selectedCampaignId || c.slug === selectedCampaignId);
            if (!camp) {
              return (
                <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
                  <PackageX className="w-16 h-16 text-[var(--cs-text-muted)] mx-auto" />
                  <h2 className="text-xl font-bold text-[var(--cs-text)]">داده‌ای یافت نشد</h2>
                  <p className="text-xs text-[var(--cs-text-muted)]">
                    {dbError ? 'خطا در اتصال به پایگاه داده. لطفاً ارتباط با دیتابیس را بررسی کنید.' : 'کمپین مورد نظر یافت نشد.'}
                  </p>
                  <button
                    onClick={() => push('/kickstarter')}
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
                paymentPlans={paymentPlans}
                onBack={() => push('/kickstarter')}
                onPreorder={handlePreorderProduct}
                onPledgeTier={handlePledgeCampaign}
                onSelectPledgeTier={handlePledgeCampaign}
                onViewVendor={handleSelectVendor}
                onViewGame={handleSelectGame}
              />
            );
          })()
        ) : selectedGameId ? (
          /* VIEW 3: Single Board Game Specs View */
          (() => {
            const gm = (directGame && (directGame.id === selectedGameId || directGame.slug === selectedGameId) ? directGame : undefined)
              ?? games.find(g => g.id === selectedGameId || g.slug === selectedGameId);
            if (!gm) {
              return (
                <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
                  <PackageX className="w-16 h-16 text-[var(--cs-text-muted)] mx-auto" />
                  <h2 className="text-xl font-bold text-[var(--cs-text)]">داده‌ای یافت نشد</h2>
                  <p className="text-xs text-[var(--cs-text-muted)]">
                    {dbError ? 'خطا در اتصال به پایگاه داده. لطفاً ارتباط با دیتابیس را بررسی کنید.' : 'بازی مورد نظر یافت نشد.'}
                  </p>
                  <button
                    onClick={() => push('/shop')}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-bold hover:brightness-110 shadow-lg shadow-violet-600/20 transition-all active:scale-95"
                  >
                    بازگشت به فروشگاه
                  </button>
                </div>
              );
            }
            return (
              <GameDetailView
                initialReviews={initialReviews}
                game={gm}
                paymentPlans={paymentPlans}
                onBack={() => push('/shop')}
                onAddToCart={handleAddGameToCart}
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
                  <PackageX className="w-16 h-16 text-[var(--cs-text-muted)] mx-auto" />
                  <h2 className="text-xl font-bold text-[var(--cs-text)]">داده‌ای یافت نشد</h2>
                  <p className="text-xs text-[var(--cs-text-muted)]">
                    {dbError ? 'خطا در اتصال به پایگاه داده. لطفاً ارتباط با دیتابیس را بررسی کنید.' : 'ناشر مورد نظر یافت نشد.'}
                  </p>
                  <button
                    onClick={() => push('/vendors')}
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
                onBack={() => push('/vendors')}
                onSelectGame={handleSelectGame}
                onSelectCampaign={handleSelectCampaign}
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
                  className="text-xs font-bold text-[var(--cs-text-muted)] hover:text-rose-600 dark:hover:text-rose-400 bg-[var(--cs-surface)] border border-[var(--cs-border-subtle)] px-3.5 py-2 rounded-xl transition-colors"
                >
                  خروج از حساب
                </button>
              </div>
              <UserProfileDashboard
                user={currentUser}
                orders={orders}
                vendors={vendors}
                onUpdateUser={setCurrentUser}
                onUploadReceipt={(orderId, receiptData) =>
                  submitReceipt(orderId, {
                    receiptImageUrl: receiptData.imageUrl,
                    installmentNumber: receiptData.stageNumber,
                  })
                }
                onViewOrderDetails={(orderId) => push(`/orders/${orderId}`)}
                onNavigateHome={() => handleNavClick('kickstarter')}
              />
            </div>
          ) : (
            <AuthForm onSuccess={() => router.refresh()} />
          )
        ) : activeTab === 'orders' ? (
          /* VIEW 6: Orders & Bank Receipt Tracker (or the detail page for
             /orders/[id] — the same customer data, one order deep). */
          route.orderId ? (
            <OrderDetailView
              orderId={route.orderId}
              orders={orders}
              vendors={vendors}
              isAuthenticated={isAuthenticated}
              isLoading={isOrdersLoading}
              onSubmitReceipt={submitReceipt}
              onBack={() => push('/orders')}
            />
          ) : (
            <OrdersTrackerView
              orders={orders}
              vendors={vendors}
              isLoadingOrders={isOrdersLoading}
              hasOrdersError={ordersError}
              onRetryOrders={() => { void refreshOrders(); }}
              onUploadReceiptForOrder={submitReceipt}
              onViewOrderDetails={(orderId) => push(`/orders/${orderId}`)}
            />
          )
        ) : activeTab === 'admin' ? (
          /* VIEW 7: Admin & Vendor Portal Dashboard. Signed-out visitors used to
             land on a dashboard rendered with the fake guest identity — they get
             a sign-in gate instead. */
          isAuthenticated ? (
            <VendorAdminDashboard
              orders={orders}
              campaigns={campaigns}
              vendors={vendors}
              user={currentUser}
              canVerifyReceipts={Boolean(currentUser.permissions?.includes('payments.verify'))}
              onApproveReceipt={handleApproveReceipt}
              onRejectReceipt={handleRejectReceipt}
              onApproveInstallmentReceipt={handleApproveInstallmentReceipt}
              onRejectInstallmentReceipt={handleRejectInstallmentReceipt}
            />
          ) : (
            <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
              <ShieldCheck className="w-16 h-16 text-[var(--cs-text-muted)] mx-auto" />
              <h2 className="text-xl font-bold text-[var(--cs-text)]">
                برای دیدن این بخش وارد شوید
              </h2>
              <p className="text-xs text-[var(--cs-text-muted)]">
                این صفحه فقط برای کاربران واردشده در دسترس است.
              </p>
              <StoreLink href={navPath('profile')}
                onSelect={() => handleNavClick('profile')}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-bold hover:brightness-110 shadow-lg shadow-violet-600/20 transition-all active:scale-95"
              >
                ورود / ثبت‌نام
              </StoreLink>
            </div>
          )
        ) : activeTab === 'vendors' ? (
          /* VIEW 8: Publishers Directory */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-[var(--cs-text)]">ناشران</h1>
              <p className="text-xs text-[var(--cs-text-muted)] mt-1">
                استودیوهای تاییدشده با سابقه تولید و اطلاعات تماس مستقیم.
              </p>
            </div>

            {vendors.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 min-w-0">
                {vendors.map((ven) => (
                  <StoreLink href={catalogPath('vendors', ven)}
                    key={ven.id}
                    onSelect={() => handleSelectVendor(ven.id)}
                    className="block min-w-0 bg-[var(--cs-surface)] border border-[var(--cn-200)]/70 dark:border-white/5 hover:border-violet-500/50 rounded-3xl p-5 sm:p-6 transition-all cursor-pointer group space-y-4 shadow-sm hover:shadow-xl hover:shadow-violet-500/5"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/60 dark:border-white/10 shrink-0">
                        <CatalogImage src={ven.logo} alt={ven.nameFa} className="w-full h-full object-cover" />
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
                      <span>شماره کارت رسمی: <strong className="text-violet-600 dark:text-violet-400 font-mono">{ven.bankCardInfo?.cardNumber || 'ثبت نشده'}</strong></span>
                      <span className="text-violet-600 dark:text-violet-400 font-bold group-hover:-translate-x-1 transition-transform">
                        مشاهده بازی‌ها ←
                      </span>
                    </div>
                  </StoreLink>
                ))}
              </div>
            ) : (
              <div className="text-center py-20 bg-[var(--cs-surface)] rounded-3xl border border-[var(--cs-border-subtle)] p-8 my-4">
                <PackageX className="w-12 h-12 text-[var(--cs-text-muted)] mx-auto mb-3" />
                <h3 className="text-lg font-bold text-[var(--cs-text-secondary)]">داده‌ای یافت نشد</h3>
                <p className="text-xs text-[var(--cs-text-muted)] mt-2">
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
              <h1 className="text-2xl sm:text-3xl font-black text-[var(--cs-text)]">{route.category ? `خرید بازی ${categoryLabelFa(route.category)}` : 'فروشگاه بازی‌های رومیزی'}</h1>
              <p className="text-xs text-[var(--cs-text-muted)] mt-1">
                بازی‌های موجود در انبار با ارسال فوری.
              </p>
            </div>

            {/* Filters Bar */}
            <div className="bg-[var(--cs-surface)] p-4 sm:p-6 rounded-3xl border border-[var(--cn-200)]/70 dark:border-white/5 space-y-4 shadow-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--cs-text-muted)] absolute right-3.5 top-3.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجوی عنوان بازی یا ناشر..."
                    className="w-full min-h-11 bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl pr-10 pl-4 py-2.5 text-xs text-[var(--cs-text)] placeholder:text-[var(--cs-text-muted)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </div>

                {/* Category Select */}
                <select
                  value={selectedCategory}
                  onChange={(e) => push(e.target.value === 'همه' ? '/shop' : `/categories/${encodeURIComponent(categorySlug(e.target.value))}`)}
                  className="min-h-11 bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl px-4 py-2.5 text-xs text-[var(--cs-text)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                >
                  <option value="همه">تمام دسته‌بندی‌ها</option>
                  {categoryOptions.map((c) => (
                    <option key={c.key} value={c.key}>{c.label}</option>
                  ))}
                </select>

                {/* Sort Option */}
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="min-h-11 bg-[var(--cs-surface-raised)] border border-[var(--cn-200)]/80 dark:border-white/10 rounded-2xl px-4 py-2.5 text-xs text-[var(--cs-text)] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                >
                  <option value="bgg">مرتب‌سازی بر اساس رتبه BGG</option>
                  <option value="priceAsc">ارزان‌ترین به گران‌ترین</option>
                  <option value="priceDesc">گران‌ترین به ارزان‌ترین</option>
                  <option value="newest">جدیدترین نسخه‌های چاپ‌شده</option>
                </select>
              </div>

              {/* Mechanism Quick Chips — data-driven, Persian-labelled, 44px tall,
                  with soft edges so scrolling never looks like broken text. */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs [mask-image:linear-gradient(90deg,transparent_0,black_16px,black_calc(100%_-_16px),transparent_100%)]">
                <span className="text-[var(--cs-text-muted)] text-[11px] shrink-0 font-medium">مکانیزم‌های داغ:</span>
                {[{ key: 'همه', label: 'همه' }, ...hotMechanisms].map((m) => (
                  <button
                    key={m.key}
                    onClick={() => setSelectedMechanism(m.key)}
                    className={`px-4 min-h-11 inline-flex items-center rounded-xl shrink-0 transition-all font-bold ${
                      selectedMechanism === m.key
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'bg-[var(--cs-surface-raised)] text-[var(--cs-text-muted)] hover:text-[var(--cs-text)] border border-[var(--cn-200)]/60 dark:border-white/5'
                    }`}
                  >
                    {m.label}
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
                    onAddToCart={(g) => handleAddGameToCart(g)}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-20 bg-[var(--cs-surface)] rounded-3xl border border-[var(--cs-border-subtle)] p-8 my-4">
                <PackageX className="w-12 h-12 text-[var(--cs-text-muted)] mx-auto mb-3" />
                <h3 className="text-lg font-bold text-[var(--cs-text-secondary)]">داده‌ای یافت نشد</h3>
                <p className="text-xs text-[var(--cs-text-muted)] mt-2">
                  {dbError
                    ? 'خطا در برقراری ارتباط با پایگاه داده. لطفاً اتصال دیتابیس در Coolify را بررسی کنید.'
                    : 'در حال حاضر هیچ محصولی در فروشگاه موجود نیست.'}
                </p>
              </div>
            )}

          </div>
        ) : activeTab === 'kickstarter' ? (
          /* VIEW 10: Dedicated Kickstarter Campaigns Page */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12 animate-in fade-in py-6">
            <h1 className="text-2xl font-black">پیش‌خرید بازی رومیزی و بردگیم</h1>
            {heroCampaign && (
              <KickstarterHero
                campaign={heroCampaign}
                onViewCampaign={handleSelectCampaign}
                onQuickPledge={(c) => handlePledgeCampaign(c, c.tiers[0])}
              />
            )}

            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Flame className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                  <h2 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">پیش‌خریدها</h2>
                </div>

                {/* Filter Pills */}
                <div className="flex items-center gap-1.5 sm:gap-2 bg-[var(--cs-surface)] p-1.5 rounded-2xl border border-[var(--cn-200)]/70 dark:border-white/5 text-xs overflow-x-auto">
                  <button
                    onClick={() => setCampaignFilter('all')}
                    className={`px-4 min-h-11 inline-flex items-center rounded-xl font-bold transition-all shrink-0 ${
                      campaignFilter === 'all'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    همه کمپین‌ها
                  </button>
                  <button
                    onClick={() => setCampaignFilter('active')}
                    className={`px-4 min-h-11 inline-flex items-center rounded-xl font-bold transition-all shrink-0 ${
                      campaignFilter === 'active'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    در حال جمع‌آوری
                  </button>
                  <button
                    onClick={() => setCampaignFilter('ending')}
                    className={`px-4 min-h-11 inline-flex items-center rounded-xl font-bold transition-all shrink-0 ${
                      campaignFilter === 'ending'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-600/20'
                        : 'text-[var(--cs-text-muted)] hover:text-[var(--cs-text)]'
                    }`}
                  >
                    روزهای پایانی
                  </button>
                  <button
                    onClick={() => setCampaignFilter('funded')}
                    className={`px-4 min-h-11 inline-flex items-center rounded-xl font-bold transition-all shrink-0 ${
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
                    <PackageX className="w-12 h-12 text-[var(--cs-text-muted)] mx-auto mb-3" />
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
              {[
                { name: 'همه بازی‌ها', tab: 'games' },
                { name: 'پیش‌خریدها', tab: 'kickstarter' },
                { name: 'ناشران', tab: 'vendors' },
              ].map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    if (item.tab) {
                      handleNavClick(item.tab as any);
                    }
                  }}
                  className="px-4 min-h-11 inline-flex items-center rounded-xl shrink-0 bg-[var(--cs-surface)] border border-[var(--cn-200)]/70 dark:border-white/5 text-[var(--cs-text-muted)] hover:text-violet-600 dark:hover:text-violet-300 hover:border-violet-500/40 text-xs font-bold transition-all shadow-xs"
                >
                  {item.name}
                </button>
              ))}
            </div>

            {/* Bento Graphic Grid Navigation Hub */}
            <HomeGraphicGrid
              onNavigate={handleNavClick}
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
                <h2 className="text-xl sm:text-2xl font-black text-[var(--cs-text)]">بازی‌های موجود در انبار</h2>

                {games.length > 0 && (
                  <StoreLink href={navPath('games')}
                    onSelect={() => handleNavClick('games')}
                    className="text-xs text-violet-600 dark:text-violet-400 font-bold hover:underline shrink-0 inline-flex items-center min-h-9"
                  >
                    مشاهده همه ←
                  </StoreLink>
                )}
              </div>

              {homeShowcaseGames.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-5">
                  {homeShowcaseGames.map((game) => (
                    <GameCard
                      key={game.id}
                      game={game}
                      onSelect={handleSelectGame}
                      onAddToCart={(g) => handleAddGameToCart(g)}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 bg-[var(--cs-surface)] rounded-3xl border border-[var(--cs-border-subtle)] p-6">
                  <PackageX className="w-10 h-10 text-[var(--cs-text-muted)] mx-auto mb-2" />
                  <h3 className="text-base font-bold text-[var(--cs-text-secondary)]">داده‌ای یافت نشد</h3>
                  <p className="text-xs text-[var(--cs-text-muted)] mt-1">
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

      {/* Cart Drawer Panel */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          push('/checkout');
        }}
        paymentPlans={paymentPlans}
      />

      {/* Comprehensive Footer — every number and link comes from the live
          catalog, so it can never advertise a campaign that no longer exists. */}
      <Footer
        onNavigate={handleNavClick}
        onSelectCampaign={handleSelectCampaign}
        campaigns={campaigns}
        gamesCount={games.length}
        vendorsCount={vendors.length}
        isAuthenticated={isAuthenticated}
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
