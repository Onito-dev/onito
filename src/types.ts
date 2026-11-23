export type ProductPaymentGateway = 'torob_pay' | 'digipay';
export type StorePaymentMethod = 'card_to_card' | ProductPaymentGateway;

export interface GameEdition {
  id: string;
  name: string;
  publisher: string;
  language: string;
  releaseYear: number;
  priceModifierToman: number;
  inStock: boolean;
  notes?: string;
}

export interface GameAddon {
  id: string;
  titleFa: string;
  titleEn?: string;
  priceToman: number;
  descriptionFa: string;
  imageUrl?: string;
  category?: 'deluxe' | 'component' | 'organizer' | 'art';
}

export interface SelectedAddon {
  addonId: string;
  titleFa: string;
  priceToman: number;
  /**
   * Units of this add-on sold on the line. Backend add-on lines carry it; a
   * legacy cart snapshot has none, which reads as one (the price is per unit
   * either way).
   */
  quantity?: number;
}

export interface StretchGoal {
  id: string;
  amountToman: number;
  titleFa: string;
  descriptionFa: string;
  isUnlocked: boolean;
  unlockDate?: string;
  icon?: string;
}

export interface CampaignTier {
  id: string;
  titleFa: string;
  titleEn: string;
  priceToman: number;
  pledgeAmountToman?: number;
  originalPriceToman?: number;
  descriptionFa: string;
  includes: string[];
  includesFa?: string[];
  estimatedDelivery: string;
  estimatedDeliveryFa?: string;
  backersCount: number;
  limitCount?: number;
  remainingCount?: number;
  isFeatured?: boolean;
  isLimited?: boolean;
  thumbnail?: string;
  recommended?: boolean;
  bonusItems?: string[];
}

export type PledgeTier = CampaignTier;

export interface CampaignUpdate {
  id: string;
  titleFa: string;
  contentFa: string;
  imageUrls?: string[];
  videoUrl?: string;
  productionStage?: 'preorders' | 'design' | 'production' | 'quality' | 'shipping';
  publishedAt?: string;
  date: string;
  authorName: string;
  isBackersOnly: boolean;
  likesCount: number;
  commentsCount: number;
}

export interface FAQItem {
  id: string;
  questionFa: string;
  answerFa: string;
}

export interface InstallmentStage {
  // Backend payment_installments id (for the pay proxy).
  id?: string;
  // Identifies the product line when one order contains multiple plans.
  cartItemId?: string;
  stageNumber: number;
  stageName: string;
  percentage?: number;
  dueDateDescription: string;
  isCurrentStage?: boolean;
  amountToman?: number;
  status?: 'paid' | 'pending' | 'under_review' | 'pending_review' | 'overdue' | 'rejected';
  paidDate?: string;
  trackingCode?: string;
  receiptImageUrl?: string;
  senderCardLast4?: string;
  notes?: string;
}

export interface InstallmentPlanConfig {
  cashbackEnabled?: boolean;
  id: string;
  title: string;
  installmentCount: number; // e.g. 1 (نقدی), 2 (دو قسطه), 3 (سه قسطه), 4 (چهار قسطه), 6 (شش قسطه)
  // Pricing inputs (backend-mirrored). NEVER rendered as a percent to the
  // customer — the UI only shows the resulting added amount.
  interestRatePercent: number; // monthly percent, simple over the whole term
  fixedFeeToman?: number; // flat fee charged on every installment (tomans)
  descriptionFa: string;
  badgeText?: string;
  stages: InstallmentStage[];
}

export interface VendorBankInfo {
  bankName: string;
  cardNumber: string;
  shebaNumber: string;
  accountHolderName: string;
  cardImageUrl?: string;
}

export interface Vendor {
  id: string;
  nameFa: string;
  nameEn: string;
  slug: string;
  logo: string;
  banner: string;
  descriptionFa: string;
  website?: string;
  instagram?: string;
  telegram?: string;
  verified: boolean;
  rating: number;
  gamesCount: number;
  campaignsCount: number;
  bankCardInfo: VendorBankInfo;
  city: string;
  foundedYear: number;
}

export interface BoardGame {
  id: string;
  slug: string;
  titleFa: string;
  titleEn: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogImageUrl?: string | null;
  /** Set to a value containing `noindex` for order-history records that must stay out of Google. */
  robots?: string | null;
  bggId: number;
  yearPublished: number;
  priceToman: number;
  originalPriceToman?: number;
  /**
   * Effective cashback rate (%) the backend will actually credit for this
   * product — its own override, else the global policy rate, and 0 while the
   * policy is off. The detail page advertises exactly this number.
   */
  cashbackPercent?: number;
  /** Product kind set by the publisher/admin panel. */
  productType?: 'regular' | 'pre_order' | 'kickstarter' | 'coming_soon' | 'out_of_stock';
  /**
   * True for a «به‌زودی» product: it is announced and listed in the store, but
   * it has not been released yet, so it must never be added to the cart.
   * Kept separate from `inStock` so the card can show the right label instead
   * of telling the customer the game is sold out.
   */
  isComingSoon?: boolean;
  inStock: boolean;
  /**
   * Sellable units, or `undefined` when the product is UNTRACKED (it has no
   * inventory row yet). The difference matters: untracked is not the same as
   * zero, and only a tracked product can be sold out.
   */
  stockCount?: number;
  inventoryTracked?: boolean;

  // Game specs
  minPlayers: number;
  maxPlayers: number;
  bestPlayerCount: string;
  recommendedPlayerCount: string;
  minPlaytime: number;
  maxPlaytime: number;
  minAge: number;
  complexityWeight: number; // 1.0 to 5.0
  boxDimensions: {
    lengthMm: number;
    widthMm: number;
    heightMm: number;
    weightGrams: number;
  };

  editions: GameEdition[];
  mechanisms: string[];
  categories: string[];

  installmentSupported?: boolean;
  paymentGateways?: Partial<Record<ProductPaymentGateway, number>>;
  installmentPlans?: InstallmentPlanConfig[];
  paymentPlanIds?: string[];

  // Production Quota / Target. `preordersCount` is the LIVE unit tally the
  // backend computes from real order lines — never a stored counter.
  targetQuotaCount?: number;
  preordersCount?: number;
  minAdvanceDepositPercentage?: number;
  availableAddons?: GameAddon[];
  productionQuotaStatus?: 'collecting_preorders' | 'quota_reached_producing' | 'assembling' | 'shipping';

  descriptionFa: string;
  shortDescriptionFa: string;
  featuresFa: string[];
  contentsListFa: string[];

  images: {
    cover: string;
    box3D?: string;
    gallery: string[];
    components?: string[];
  };

  vendorId: string;
  vendor?: Vendor;

  isKickstarter: boolean;
  campaignId?: string;
  /**
   * Present when a LIVE campaign is pre-selling this product: the product is a
   * pre-order right now, so the campaign page — not this page — owns the sale.
   */
  preorderCampaign?: { id: string; slug?: string; titleFa?: string };

  rating: number;
  reviewsCount: number;
  bggRank?: number;
  tags: string[];
}

export interface KickstarterCampaign {
  id: string;
  slug: string;
  gameId: string;
  /** The linked product — always present on panel-created campaigns (the
      payload-embedded `game` often is not). Powers the real add-ons fetch. */
  productId?: string;
  /** Pre-order page copy, editable from the admin/publisher panels; empty
      falls back to the built-in default text in CampaignDetailView. */
  orderingGuideFa?: string;
  productionProcessFa?: string;
  /** Copy of the «روند حدنصاب تولید» card; empty = built-in default text. */
  productionTargetFa?: string;
  termsFa?: string;
  estimatedDelivery?: string;
  game?: BoardGame;
  vendorId: string;
  vendor?: Vendor;

  titleFa: string;
  titleEn: string;
  summaryFa: string;
  storyFa: string;
  productionTimelineFa: { month: string; title: string; desc: string; done: boolean }[];

  goalToman: number;
  raisedToman: number;
  backersCount: number;
  startDate: string;
  endDate: string;
  status: 'active' | 'funded' | 'upcoming' | 'ended';

  // Base Game Price & Target Quota Workflow. `targetQuotaCount` is the
  // publisher's declared production quota and `preordersCount` the live unit
  // tally from real orders (both optional: a panel-created campaign may declare
  // no quota, and an unreachable/older backend sends no tally).
  daysRemaining?: number;
  basePriceToman: number;
  /** Effective cashback rate — the linked product's, pinned by the backend. */
  cashbackPercent?: number;
  targetQuotaCount?: number;
  preordersCount?: number;
  quotaReached?: boolean;
  minAdvanceDepositPercentage?: number;
  productionQuotaStatus?: 'collecting_preorders' | 'quota_reached_producing' | 'assembling' | 'shipping';
  availableAddons: GameAddon[];

  tiers?: CampaignTier[];
  stretchGoals: StretchGoal[];
  updates: CampaignUpdate[];
  faqs: FAQItem[];
  risksFa: string;

  installmentSupported: boolean;
  installmentPlans: InstallmentPlanConfig[];

  featuredVideoUrl?: string;
  heroBanner: string;
  prototypeImages: string[];
}

export interface CartItem {
  preferredGateway?: ProductPaymentGateway;
  id: string;
  gameId: string;
  gameTitleFa: string;
  gameTitleEn: string;
  // Legacy aliases retained for historic order payloads.
  titleFa?: string;
  campaignHero?: string;
  image?: string;
  coverImage: string;
  vendorId: string;
  vendorName: string;

  isKickstarter: boolean;
  campaignId?: string;

  editionId?: string;
  editionName?: string;

  tierId?: string;
  tierTitle?: string;

  quantity: number;
  unitPriceToman: number; // Base game unit price

  // Selected Optional Add-ons
  selectedAddons?: SelectedAddon[];
  addonsTotalPriceToman?: number;

  /**
   * Shipping method chosen for THIS game at checkout. Persisted per order line
   * so one order can ship different titles with different carriers.
   */
  shippingMethodId?: string;
  shippingMethodName?: string;

  // Per-Item Selected Installment Plan
  selectedInstallmentPlanId?: string;
  selectedInstallmentPlanTitle?: string;
  advancePayableTodayToman?: number;
  totalPayableToman?: number;
  installmentStages?: {
    stageNumber: number;
    stageName: string;
    amountToman: number;
    dueDateDescription: string;
  }[];
  // The plan belongs to this cart line, never to the cart as a whole.
  installmentPlan?: InstallmentPlanConfig;

  /**
   * Effective cashback rate (%) this line carries — the product's own rate (or
   * the policy default) exactly as the public catalog exposed it. Shown as a
   * toman estimate in the cart and at checkout; the server re-resolves it at
   * order time and snapshots it on the line.
   */
  cashbackPercent?: number;

  /**
   * The price this line was discounted FROM — the product's (or the chosen
   * campaign tier's) original price at the moment it was added, and on an order
   * line the value the server snapshotted at checkout.
   *
   * Undefined means "no known discount": a legacy line, or a product with no
   * original price. The live catalog's original price must never be substituted,
   * or an admin editing it would rewrite what a past order saved.
   */
  originalUnitPriceToman?: number;
}

export interface UserAddress {
  id: string;
  title?: string;
  recipientName?: string;
  receiverName?: string;
  phone?: string;
  receiverPhone?: string;
  province: string;
  city: string;
  fullAddress: string;
  postalCode: string;
  isDefault?: boolean;
}

export interface InstallmentScheduleItem {
  // Backend payment_installments id (for the pay proxy).
  id?: string;
  // Identifies the product line when one order contains multiple plans.
  cartItemId?: string;
  installmentNumber: number;
  title: string;
  amountToman: number;
  status: 'paid' | 'pending' | 'under_review' | 'pending_review' | 'overdue' | 'rejected';
  dueDate: string;
  dueDateFa: string;
  paidDate?: string;
  receiptUrl?: string;
  receiptImageUrl?: string;
  trackingCode?: string;
  senderCardLast4?: string;
}

export interface CardToCardDetails {
  vendorId: string;
  vendorName: string;
  bankName: string;
  cardNumber: string;
  shebaNumber: string;
  accountHolder: string;
  receiptImageUrl?: string;
  trackingNumber?: string;
  senderCardLast4?: string;
  depositTime?: string;
  depositDate?: string;
  rejectedReason?: string;
  verifiedAt?: string;
}

export interface Order {
  shipments?: import('@onito/shared-types/shipping').ShipmentTracking[];
  id: string;
  orderNumber: string;
  userId: string;
  user: {
    name: string;
    displayName?: string;
    phone: string;
    address: UserAddress;
  };
  items: CartItem[];
  totalItemsPriceToman: number;
  totalAmountToman?: number;
  discountAmountToman: number;
  couponCode?: string;
  shippingFeeToman: number;
  finalPayableToman: number;
  /**
   * Cashback this order earns across its approved payments — computed from each
   * line's snapshotted rate on its goods (after its share of the coupon), the
   * same math the backend credits with. `undefined`/0 when cashback is off.
   */
  cashbackEarnedToman?: number;
  /**
   * Toman the PRODUCT discounts on this order's lines saved (`originalUnitPrice`
   * − the sold unit price, per unit), read from each line's SNAPSHOT. 0/undefined
   * when the order carried no discount or predates the snapshot — the checkout's
   * coupon discount is a separate, order-level figure (`discountAmountToman`).
   */
  savedToman?: number;
  /**
   * The uniform product-discount percentage behind `savedToman`; omitted when the
   * order's discounted lines were sold at different rates (a mixed cart), where a
   * single percentage would be a lie.
   */
  savedPercent?: number;

  paymentMethod: 'online_gateway' | 'card_to_card' | 'installments' | 'wallet' | 'torob_pay' | 'digipay';
  gatewayFeeToman?: number;
  shippingMethodId?: string;
  paymentStatus: 'pending' | 'pending_receipt' | 'receipt_uploaded' | 'verified_paid' | 'paid' | 'rejected' | 'installments_active' | 'under_review' | 'refunded' | 'refund_pending';
  orderStatus: 'in_review' | 'processing' | 'production' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';
  status?: string;

  cardToCardDetails?: CardToCardDetails;
  bankReceipt?: {
    trackingCode?: string;
    receiptImageUrl?: string;
  };
  installmentSchedule?: InstallmentScheduleItem[];
  installmentStages?: InstallmentStage[];
  selectedInstallmentPlanId?: string;

  createdAt: string;
  createdAtFa: string;
  notes?: string;
}

export interface WalletTransaction {
  id: string;
  type: 'deposit' | 'withdraw' | 'installment_pay' | 'order_pay' | 'purchase' | 'cashback' | 'refund';
  amountToman: number;
  titleFa: string;
  descriptionFa: string;
  dateFa: string;
  date: string;
  trackingCode?: string;
  status: 'success' | 'pending' | 'under_review' | 'pending_review' | 'failed' | 'rejected';
  receiptImageUrl?: string;
  senderCardLast4?: string;
  relatedOrderId?: string;
}

export interface UserWallet {
  balanceToman: number;
  blockedBalanceToman: number;
  cashbackEarnedToman: number;
  totalSpentToman: number;
  transactions: WalletTransaction[];
}

export interface User {
  id: string;
  phone: string;
  /** How the customer is addressed in the store (never an invoice/parcel name). */
  displayName: string;
  /** The customer's real name, kept separate from the display name. */
  fullName?: string;
  username: string;
  email?: string;
  role: 'user' | 'admin' | 'vendor';
  /**
   * Raw backend role slugs + permission slugs from `GET /api/v1/me`. The store
   * uses them to decide what it may OFFER — the API still enforces every rule.
   * `role` above is only the legacy 3-way store label.
   */
  roles?: string[];
  permissions?: string[];
  publisherId?: string | null;
  telegramUsername?: string;
  addresses: UserAddress[];
  wallet?: UserWallet;
  createdAt: string;
}

export interface FilterState {
  searchQuery: string;
  category: string;
  mechanism: string;
  minPrice: number;
  maxPrice: number;
  playerCount: number | null;
  minAge: number | null;
  maxPlaytime: number | null;
  complexity: number | null; // 1-5
  onlyKickstarter: boolean;
  onlyInStock: boolean;
  vendorId: string;
  sortBy: 'popular' | 'newest' | 'price_asc' | 'price_desc' | 'funded_percent' | 'ending_soon';
}
