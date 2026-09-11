import { BoardGame, KickstarterCampaign, Order, Vendor } from '../types';

export function formatToman(amount: number): string {
  if (typeof amount !== 'number' || isNaN(amount)) return '۰ تومان';
  return amount.toLocaleString('fa-IR') + ' تومان';
}

export function formatNumberFa(num: number): string {
  if (typeof num !== 'number' || isNaN(num)) return '۰';
  return num.toLocaleString('fa-IR');
}

export function calculateProgressPercentage(raised: number, goal: number): number {
  if (!goal || goal <= 0) return 0;
  const pct = Math.round((raised / goal) * 100);
  return pct;
}

export function getDaysLeft(endDateString: string): number {
  const end = new Date(endDateString).getTime();
  const now = new Date('2026-08-18T11:00:00Z').getTime();
  const diff = end - now;
  if (diff <= 0) return 0;
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function getComplexityLabel(weight: number): { label: string; color: string; desc: string } {
  if (weight <= 1.5) return { label: 'بسیار ساده / مهمانی', color: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', desc: 'مناسب همه رده‌های سنی، یادگیری زیر ۵ دقیقه' };
  if (weight <= 2.5) return { label: 'متوسط / خانوادگی', color: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30', desc: 'استراتژی روان و جذاب برای جمع‌های دوستانه' };
  if (weight <= 3.5) return { label: 'استراتژیک متوسط رو به بالا', color: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30', desc: 'تصمیم‌گیری‌های عمیق و تفکر تاکتیکی' };
  return { label: 'سنگین و پیچیده (Hardcore)', color: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30', desc: 'مخصوص بردگیمرهای حرفه‌ای با ساعت‌ها تحلیل و نبرد فکری' };
}

// Generate JSON-LD Structured Data for SEO
export function generateGameSchemaJsonLd(game: BoardGame, vendor?: Vendor) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: game.titleFa,
    alternateName: game.titleEn,
    image: [game.images.cover, ...(game.images.gallery || [])],
    description: game.shortDescriptionFa || game.descriptionFa,
    sku: `BG-${game.id}`,
    brand: {
      '@type': 'Brand',
      name: vendor?.nameFa || 'Onito Board Games'
    },
    offers: {
      '@type': 'Offer',
      url: `https://onito.ir/games/${game.slug}`,
      priceCurrency: 'IRR',
      price: game.priceToman * 10, // In Rials for standard schema or Toman
      priceValidUntil: '2027-01-01',
      itemCondition: 'https://schema.org/NewCondition',
      availability: game.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: {
        '@type': 'Organization',
        name: vendor?.nameFa || 'Onito Platform'
      }
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: game.rating,
      reviewCount: game.reviewsCount
    }
  };
}

export function generateCampaignSchemaJsonLd(campaign: KickstarterCampaign, game?: BoardGame, vendor?: Vendor) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Project',
    name: campaign.titleFa,
    alternateName: campaign.titleEn,
    description: campaign.summaryFa,
    image: campaign.heroBanner,
    funder: {
      '@type': 'Organization',
      name: vendor?.nameFa || campaign.vendor?.nameFa || 'Onito Crowdfund'
    },
    offers: (campaign.tiers || []).map(tier => ({
      '@type': 'Offer',
      name: tier.titleFa,
      price: (tier.priceToman || tier.pledgeAmountToman || 0) * 10,
      priceCurrency: 'IRR',
      description: tier.descriptionFa
    }))
  };
}

export function calculateInstallmentBreakdown(
  baseAmountToman: number,
  plan: {
    installmentCount: number;
    interestRatePercent: number;
    // Optional flat fee charged on EVERY installment (tomans) — same formula
    // as the backend InstallmentsService so displayed totals match reality.
    fixedFeeToman?: number;
    stages: { stageNumber: number; stageName: string; percentage?: number; dueDateDescription: string; isCurrentStage?: boolean }[];
  }
) {
  // Backend formula (simple interest over the whole term):
  //   interest = round(principal × monthlyRate%) × installmentCount
  //   fees     = fixedFeeToman × installmentCount
  // The customer only ever sees the resulting AMOUNT — never the percent.
  const count = plan.installmentCount || 1;
  const interestAmount = Math.round(baseAmountToman * ((plan.interestRatePercent || 0) / 100)) * count;
  const feeAmount = Math.round((plan.fixedFeeToman || 0)) * count;
  // Total added cost (interest + flat fees) shown to the user as an amount only.
  const addedCostToman = interestAmount + feeAmount;
  const totalAmount = baseAmountToman + addedCostToman;

  const defaultPercentage = plan.stages.length > 0 ? (100 / plan.stages.length) : 100;

  const stageBreakdowns = plan.stages.map((stage, idx) => {
    const pct = stage.percentage !== undefined ? stage.percentage : defaultPercentage;
    const stageAmount = Math.round(totalAmount * (pct / 100));
    return {
      ...stage,
      percentage: pct,
      amountToman: stageAmount,
      isCurrentStage: stage.isCurrentStage ?? (idx === 0)
    };
  });

  // Adjust any small rounding delta to the first stage
  const sumStages = stageBreakdowns.reduce((acc, s) => acc + s.amountToman, 0);
  const delta = totalAmount - sumStages;
  if (delta !== 0 && stageBreakdowns.length > 0) {
    stageBreakdowns[0].amountToman += delta;
  }

  const advancePayableTodayToman = stageBreakdowns[0]?.amountToman || totalAmount;

  return {
    baseAmountToman,
    interestRatePercent: plan.interestRatePercent || 0,
    fixedFeeToman: plan.fixedFeeToman || 0,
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


