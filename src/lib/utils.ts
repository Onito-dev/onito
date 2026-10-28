import { BoardGame, KickstarterCampaign, Order, Vendor } from '../types';
import { seoImageUrl } from '@onito/shared-types/seo';

export function formatToman(amount: number): string {
  if (typeof amount !== 'number' || isNaN(amount)) return '۰ تومان';
  return amount.toLocaleString('fa-IR') + ' تومان';
}

export function formatNumberFa(num: number): string {
  if (typeof num !== 'number' || isNaN(num)) return '۰';
  return num.toLocaleString('fa-IR');
}

/** Incomplete or contradictory catalog values must not look like real specifications. */
export function formatGameRange(min: number | undefined, max: number | undefined, unit: string): string {
  if (typeof min !== 'number' || typeof max !== 'number' || !Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max < min) return 'ثبت نشده';
  return min === max ? `${formatNumberFa(min)} ${unit}` : `${formatNumberFa(min)} تا ${formatNumberFa(max)} ${unit}`;
}

export function calculateProgressPercentage(raised: number, goal: number): number {
  if (!goal || goal <= 0) return 0;
  const pct = Math.round((raised / goal) * 100);
  return pct;
}

export function getDaysLeft(endDateString: string): number {
  const end = new Date(endDateString).getTime();
  if (!Number.isFinite(end)) return 0;
  const diff = end - Date.now();
  if (diff <= 0) return 0;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function getComplexityLabel(weight: number): { label: string; color: string; desc: string } {
  if (weight <= 1.5) return { label: 'بسیار ساده / مهمانی', color: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', desc: 'مناسب همه رده‌های سنی، یادگیری زیر ۵ دقیقه' };
  if (weight <= 2.5) return { label: 'متوسط / خانوادگی', color: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30', desc: 'استراتژی روان و جذاب برای جمع‌های دوستانه' };
  if (weight <= 3.5) return { label: 'استراتژیک متوسط رو به بالا', color: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30', desc: 'تصمیم‌گیری‌های عمیق و تفکر تاکتیکی' };
  return { label: 'سنگین و پیچیده (Hardcore)', color: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30', desc: 'مخصوص بردگیمرهای حرفه‌ای با ساعت‌ها تحلیل و نبرد فکری' };
}

/**
 * "مستفیل گیمز (Mastophil)" → "مستفیل گیمز". On a 170px phone card the full
 * vendor name + year cannot both fit, and truncating a mixed Persian/Latin
 * string cuts it in the middle of the Latin part ("…ophil)"), so narrow cards
 * show the Persian name only.
 */
export function primaryNameFa(name: string): string {
  const trimmed = (name || '').trim();
  return trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim() || trimmed;
}

/**
 * Build a responsive `srcset` for Unsplash-style CDN URLs by rewriting the
 * `w=`/`q=` query params. Mobile cards were pulling 800px JPEGs into 170px
 * slots; with a srcset the browser only fetches the size it needs.
 * Returns undefined for URLs we can't safely rewrite (nothing is emitted).
 */
export function imageSrcSet(
  url: string,
  widths: number[] = [320, 480, 640, 800],
  quality = 72
): string | undefined {
  if (!url || !/[?&]w=\d+/.test(url)) return undefined;
  return widths
    .map((w) => {
      const withW = url.replace(/([?&])w=\d+/, `$1w=${w}`);
      const withQ = /[?&]q=\d+/.test(withW) ? withW.replace(/([?&])q=\d+/, `$1q=${quality}`) : withW;
      return `${withQ} ${w}w`;
    })
    .join(', ');
}

/** BGG mechanism keys arrive from the API in English — show them in Persian. */
export const MECHANISM_LABELS_FA: Record<string, string> = {
  'Engine Building': 'موتورسازی',
  'Grid Movement': 'حرکت شبکه‌ای',
  'Variable Player Powers': 'قدرت متغیر بازیکنان',
  'Resource Management': 'مدیریت منابع',
  'Solo / Automa': 'تک‌نفره / اتوما',
  'Solo Mode': 'حالت تک‌نفره',
  'Deck Construction': 'دک‌بندی',
  'Scenario / Mission': 'سناریو / مأموریت',
  'Tile Placement': 'چیدمان تایل',
  'Pattern Building': 'الگوسازی',
  'Open Drafting': 'درفتینگ باز',
  'Set Collection': 'جمع‌آوری مجموعه',
  'Card Drafting': 'کارت درفتینگ',
  'Area Majority / Influence': 'اکثریت / نفوذ منطقه‌ای',
  'Area Control': 'کنترل منطقه',
  'Action Points': 'نقاط اکشن',
  'Hand Management': 'مدیریت دست',
  'Take That': 'حمله متقابل (Take That)',
  'Hidden Roles': 'نقش‌های پنهان',
  'Dice Rolling': 'تاس‌ریزی',
  'Modular Board': 'صفحه ماژولار',
  'Cooperative Game': 'مشارکتی',
  'Deck Building': 'دک‌بندی',
  'Deck, Bag, and Pool Building': 'دک‌بندی',
  'Worker Placement': 'کارگرگذاری',
  'Route/Network Building': 'مسیریابی',
  'Push Your Luck': 'ریسک و شانس',
  'Simultaneous Action Selection': 'انتخاب همزمان اکشن',
};

/** Persian label for a BGG mechanism key; falls back to the raw key. */
export function mechanismLabelFa(key: string): string {
  return MECHANISM_LABELS_FA[key] || key;
}

/** BGG category keys are English in the API; the store UI is Persian. */
export const CATEGORY_LABELS_FA: Record<string, string> = {
  Economic: 'اقتصادی',
  'Science Fiction': 'علمی-تخیلی',
  'Alternate History': 'تاریخ جایگزین',
  Miniatures: 'مینیاتوری',
  'Territory Building': 'قلمرو‌سازی',
  Animals: 'حیوانات',
  Environmental: 'محیط زیست',
  Puzzle: 'پازل',
  'Family Game': 'خانوادگی',
  Cooperative: 'مشارکتی',
  'Persian Folklore': 'فرهنگ و افسانه ایرانی',
  Mythology: 'اساطیری',
  Fighting: 'نبرد',
  Fantasy: 'فانتزی',
  'Card Game': 'کارت‌بازی',
  Strategy: 'استراتژی',
  Adventure: 'ماجراجویی',
  Wargame: 'جنگی',
  'Abstract Strategy': 'استراتژی انتزاعی',
  Dice: 'تاس',
  'Party Game': 'مهمانی',
  Horror: 'وحشت',
  'City Building': 'شهرسازی',
  Bluffing: 'بلوف',
  Negotiation: 'مذاکره',
  Deduction: 'استنتاج',
  Racing: 'مسابقه‌ای',
  'Space Exploration': 'اکتشاف فضایی',
  Exploration: 'اکتشاف',
  Civilization: 'تمدن',
  Medieval: 'قرون وسطی',
  Ancient: 'باستانی',
  Humor: 'طنز',
  Nautical: 'دریایی',
  Pirates: 'دزدان دریایی',
  'World War II': 'جنگ جهانی دوم',
  Zombies: 'زامبی',
  'Action / Dexterity': 'حرکتی / مهارتی',
  Trivia: 'دانستنی‌ها',
  'Real-time': 'زمان‌واقعی',
  'Murder / Mystery': 'معمایی',
  Trains: 'قطار',
  Political: 'سیاسی',
  Educational: 'آموزشی',
  Sports: 'ورزشی',
  Music: 'موسیقی',
};

/** Persian label for a BGG category key; falls back to the raw key. */
export function categoryLabelFa(key: string): string {
  return CATEGORY_LABELS_FA[key] || key;
}

// Product data is emitted by the server, using the same values the page displays.
export function generateGameSchemaJsonLd(game: BoardGame, vendor?: Vendor, origin = 'https://onito.ir') {
  const path = '/shop/' + encodeURIComponent(game.slug || game.id);
  const url = new URL(path, origin).href;
  const images = [...new Set([game.images.cover, ...(game.images.gallery || [])])]
    .filter(image => image && !image.includes('placeholder')).map(image => seoImageUrl(image, origin)).filter(Boolean);
  return {
    '@context': 'https://schema.org', '@type': 'Product', '@id': url + '#product', url,
    name: game.titleFa, alternateName: game.titleEn,
    ...(images.length ? { image: images } : {}),
    description: (game.shortDescriptionFa || game.descriptionFa || '').replace(/<[^>]*>/g, ' ').replace(/[#*`]/g, '').replace(/\s+/g, ' ').trim(),
    ...(vendor?.nameFa ? { brand: { '@type': 'Brand', name: vendor.nameFa } } : {}),
    ...(game.priceToman > 0 ? { offers: {
      '@type': 'Offer', url, priceCurrency: 'IRR', price: game.priceToman * 10,
      itemCondition: 'https://schema.org/NewCondition',
      availability: game.inStock && !game.isComingSoon ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: vendor?.nameFa || 'اونیتو' },
    } } : {}),
    ...(game.reviewsCount > 0 && game.rating >= 1 && game.rating <= 5 ? { aggregateRating: {
      '@type': 'AggregateRating', ratingValue: game.rating, reviewCount: game.reviewsCount, bestRating: 5, worstRating: 1,
    } } : {}),
  };
}

export function generateCampaignSchemaJsonLd(campaign: KickstarterCampaign, game?: BoardGame, vendor?: Vendor, origin = 'https://onito.ir') {
  const url = new URL('/kickstarter/' + encodeURIComponent(campaign.slug || campaign.id), origin).href;
  return {
    ...(game ? generateGameSchemaJsonLd(game, vendor, origin) : { '@context': 'https://schema.org', '@type': 'Product' }),
    // Campaign pages do not display the product's reviews; do not inherit a rating.
    aggregateRating: undefined,
    '@id': url + '#product', url, name: campaign.titleFa, alternateName: campaign.titleEn,
    description: campaign.summaryFa,
    ...(campaign.heroBanner && !campaign.heroBanner.includes('placeholder') && seoImageUrl(campaign.heroBanner, origin) ? { image: [seoImageUrl(campaign.heroBanner, origin)] } : {}),
    ...(campaign.basePriceToman > 0 ? { offers: {
      '@type': 'Offer', url, price: campaign.basePriceToman * 10, priceCurrency: 'IRR',
      availability: campaign.status === 'active' ? 'https://schema.org/PreOrder' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: vendor?.nameFa || campaign.vendor?.nameFa || 'اونیتو' },
    } } : {}),
  };
}

/**
 * Split a total into `count` near-equal parts, the LAST one absorbing the
 * remainder — an exact mirror of the backend's `InstallmentsService.splitAmount`
 * (BigInt division truncates the same way for positive amounts). The schedule
 * the customer sees here is therefore byte-for-byte the schedule the API will
 * create for the order.
 */
export function splitInstallmentAmounts(totalToman: number, count: number): number[] {
  const n = Math.max(1, Math.round(count) || 1);
  const total = Math.max(0, Math.round(totalToman));
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - base * (n - 1) : base));
}

export function calculateInstallmentBreakdown(
  baseAmountToman: number,
  plan?: {
    installmentCount: number;
    interestRatePercent: number;
    // Optional flat fee charged on EVERY installment (tomans) — same formula
    // as the backend InstallmentsService so displayed totals match reality.
    fixedFeeToman?: number;
    stages?: { stageNumber: number; stageName: string; percentage?: number; dueDateDescription: string; isCurrentStage?: boolean }[];
  }
) {
  // Backend formula (simple interest over the whole term):
  //   interest = round(principal × monthlyRate%) × installmentCount
  //   fees     = fixedFeeToman × installmentCount
  // The customer only ever sees the resulting AMOUNT — never the percent.
  //
  // `plan` is optional because a product may legitimately offer NO plan (not
  // installment-enabled, out of stock, or «به‌زودی»). The page still computes
  // a one-payment breakdown for its price display instead of dereferencing an
  // undefined plan and crashing the whole page.
  const count = Math.max(1, Math.round(plan?.installmentCount || plan?.stages?.length || 1));
  const principal = Math.max(0, Math.round(baseAmountToman || 0));
  const interestAmount = Math.round(principal * ((plan?.interestRatePercent || 0) / 100)) * count;
  const feeAmount = Math.round(plan?.fixedFeeToman || 0) * count;
  // Total added cost (interest + flat fees) shown to the user as an amount only.
  const addedCostToman = interestAmount + feeAmount;
  const totalAmount = principal + addedCostToman;

  const amounts = splitInstallmentAmounts(totalAmount, count);

  // Stage metadata (due-date copy) is borrowed from the plan when the backend
  // provides it; the AMOUNTS always come from the backend-equal split above.
  const stageBreakdowns = amounts.map((amountToman, idx) => {
    const meta = plan?.stages?.[idx];
    return {
      stageNumber: idx + 1,
      stageName: idx === 0 ? 'پیش‌پرداخت' : `قسط ${idx + 1}`,
      percentage: 100 / count,
      dueDateDescription: meta?.dueDateDescription || (idx === 0 ? 'امروز هنگام ثبت سفارش' : `${idx * 30} روز بعد`),
      isCurrentStage: idx === 0,
      amountToman,
    };
  });

  const advancePayableTodayToman = stageBreakdowns[0]?.amountToman ?? totalAmount;

  return {
    baseAmountToman: principal,
    interestRatePercent: plan?.interestRatePercent || 0,
    fixedFeeToman: plan?.fixedFeeToman || 0,
    // Amount-only cost of paying in installments (interest + fees combined).
    interestAmountToman: addedCostToman,
    totalPayableToman: totalAmount,
    advancePayableTodayToman,
    stages: stageBreakdowns,
    perInstallmentAvg: Math.round(totalAmount / count)
  };
}

export const generateCampaignJsonLd = generateCampaignSchemaJsonLd;
export const generateGameJsonLd = generateGameSchemaJsonLd;


