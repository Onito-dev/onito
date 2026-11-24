import type { Prisma } from '@prisma/client';

export const bambooFirstPurchaseId = '562db1b8-0cc5-4a70-97be-18be2ddd974f';

export function isBambooGames(publisher: { slug: string; nameFa: string; nameEn: string | null }) {
  return [publisher.slug, publisher.nameFa, publisher.nameEn].some(name => {
    const key = name?.normalize('NFKC').toLowerCase().replace(/ي/g, 'ی').replace(/[^\p{L}]/gu, '');
    return key === 'bamboogames' || key === 'بامبوگیمز';
  });
}

export async function provisionBambooFirstPurchase(db: Prisma.TransactionClient,
  publisher: { id: string; slug: string; nameFa: string; nameEn: string | null }) {
  if (!isBambooGames(publisher)) return;
  await db.rewardMedal.createMany({
    data: {
      id: bambooFirstPurchaseId,
      publisherId: publisher.id,
      title: 'اولین خرید بازی بامبو گیمز',
      description: 'با اولین سفارش پرداخت‌شدهٔ یکی از بازی‌های بامبو گیمز از فروشگاه اونیتو، این نشان را دریافت می‌کنی.',
      criteria: [{ kind: 'order', target: 1 }],
      active: true,
      siteManaged: true,
    },
    skipDuplicates: true,
  });
}
