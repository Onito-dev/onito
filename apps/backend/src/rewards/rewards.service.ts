import { randomBytes, randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeIranianPhone, type RewardDashboard, type RewardMedal } from '@onito/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { phoneStorageVariants } from '../common/utils/phone';
import { PrismaService } from '../prisma/prisma.service';
import { getRewardActivity, getTableReport, rewardUsageByMedal, usedRewardCoupons } from './reward-activity';
import { earnedReward, progressFor, rewardAvailable, rewardDiscount, type RewardRuleInput } from './reward-rules';

import { bambooFirstPurchaseId, isBambooGames } from './site-medals';

const publisherInfo = { select: { nameFa: true } } satisfies Prisma.PublisherDefaultArgs;
const manageInclude = {
  publisher: publisherInfo,
  _count: { select: { claims: true } },
} satisfies Prisma.RewardMedalInclude;

function owner(actor: AuthUser) {
  if (actor.roles.some(role => role === 'admin' || role === 'super_admin')) return undefined;
  if (!actor.roles.includes('publisher') || !actor.publisherId) throw new ForbiddenException('دسترسی غیرمجاز.');
  return actor.publisherId;
}

function definition(row: Prisma.RewardMedalGetPayload<{ include: typeof manageInclude }>, usedCount: number) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    publisherId: row.publisherId,
    publisherName: row.publisher?.nameFa ?? null,
    criteria: progressFor(row, () => 0).map(({ kind, target }) => ({ kind, target })),
    discount: rewardDiscount(row),
    reportEnabled: row.reportEnabled,
    active: row.active,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    claimCount: row._count.claims,
    usedCount,
    siteManaged: row.siteManaged,
  };
}

@Injectable()
export class RewardsService {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  async dashboard(userId: string): Promise<RewardDashboard> {
    const now = new Date();
    const [entries, { count, activity }, goldAwards] = await Promise.all([
      this.db.rewardMedal.findMany({
        where: {
          OR: [
            { active: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
            { claims: { some: { userId } } },
          ],
        },
        include: {
          publisher: publisherInfo,
          claims: { where: { userId }, select: { coupon: { select: { id: true, code: true } } } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      getRewardActivity(this.db, userId, true),
      this.db.publisherGoldAward.findMany({
        where: { userId },
        select: {
          id: true, reason: true, awardedAt: true,
          publisher: { select: { slug: true, nameFa: true, nameEn: true } },
        },
        orderBy: [{ awardedAt: 'desc' }, { id: 'asc' }],
      }),
    ]);
    const couponIds = entries.flatMap(row => row.claims.map(claim => claim.coupon.id));
    const used = await usedRewardCoupons(this.db, couponIds);
    const medals = entries.map(row => {
      const criteria = progressFor(row, count);
      const coupon = row.claims[0]?.coupon;
      return {
        id: row.id, title: row.title, description: row.description,
        publisherName: row.publisher?.nameFa ?? null,
        criteria, earned: earnedReward(criteria),
        siteManaged: row.siteManaged,
        ...(row.id === bambooFirstPurchaseId ? { artwork: 'bamboo-first-purchase' as const } : {}),
        discount: rewardDiscount(row),
        coupon: coupon ? { code: coupon.code, used: used.has(coupon.id) } : null,
        reportEnabled: row.reportEnabled,
        available: rewardAvailable(row, now),
        endsAt: row.endsAt?.toISOString() ?? null,
      };
    });
    const goldMedals: RewardMedal[] = goldAwards.map(({ id, reason, awardedAt, publisher }) => ({
      id, title: 'نشان طلایی ' + publisher.nameFa, description: '', publisherName: publisher.nameFa,
      criteria: [], earned: true, discount: null, coupon: null, reportEnabled: false, available: true, endsAt: null,
      publisherGold: { reason, awardedAt: awardedAt.toISOString(), artwork: isBambooGames(publisher) ? 'bamboo-games' : null },
    }));
    return { medals: [...goldMedals, ...medals], activity };
  }

  async awardPublisherGold(actor: AuthUser, body: unknown, ip?: string) {
    const publisherId = actor.publisherId;
    if (!actor.roles.includes('publisher') || !publisherId) throw new ForbiddenException('دسترسی غیرمجاز.');

    const input = body as { phone?: unknown; reason?: unknown } | null;
    const phone = typeof input?.phone === 'string' && input.phone.length <= 32 ? normalizeIranianPhone(input.phone) : '';
    const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
    if (!/^09\d{9}$/.test(phone)) throw new BadRequestException('شمارهٔ موبایل حساب اونیتو معتبر نیست.');
    if (!reason || reason.length > 800) throw new BadRequestException('دلیل اعطا باید بین ۱ تا ۸۰۰ نویسه باشد.');

    const id = randomUUID();
    const result = await this.db.$transaction(async tx => {
      const membership = await tx.publisherMember.findFirst({
        where: { publisherId, userId: actor.id, publisher: { status: 'active' }, user: { status: 'active' } },
        select: { publisherId: true },
      });
      if (!membership) throw new ForbiddenException('دسترسی غیرمجاز.');

      let recipients = await tx.user.findMany({
        where: { phone: { in: phoneStorageVariants(phone) } }, select: { id: true, status: true }, take: 2,
      });
      if (recipients.length === 0) {
        // Also support legacy accounts whose stored number contains localized digits or formatting.
        recipients = await tx.$queryRaw<typeof recipients>`
          SELECT id, status FROM users
          WHERE regexp_replace(
            translate(phone, '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[[:space:]().+-]', '', 'g'
          ) IN (${Prisma.join(phoneStorageVariants(phone).map(number => number.replace('+', '')))})
          LIMIT 2`;
      }
      const [recipient] = recipients;
      if (recipients.length !== 1 || recipient.status !== 'active') {
        throw new NotFoundException('برای این شماره یک حساب فعال و قابل تأیید پیدا نشد.');
      }

      const { count } = await tx.publisherGoldAward.createMany({
        data: { id, publisherId, userId: recipient.id, awardedById: actor.id, reason },
        skipDuplicates: true,
      });
      return { userId: recipient.id, awarded: count === 1 };
    });

    if (result.awarded) {
      await this.audit.write({
        actor, ip, action: 'AWARD_PUBLISHER_GOLD', entityKind: 'PublisherGoldAward', entityId: id,
        newValue: { publisherId, userId: result.userId, reason },
      });
    }
    return { awarded: result.awarded };
  }

  async claim(userId: string, rewardId: string) {
    return this.db.$transaction(async tx => {
      const row = await this.lockMedal(tx, rewardId);
      const existing = await tx.rewardClaim.findUnique({
        where: { medalId_userId: { medalId: rewardId, userId } },
        include: { coupon: { select: { id: true, code: true } } },
      });
      const discount = rewardDiscount(row);
      if (!discount || !rewardAvailable(row, new Date())) throw new BadRequestException('این تخفیف در دسترس نیست.');
      const activity = await getRewardActivity(tx, userId);
      if (!earnedReward(progressFor(row, activity.count))) throw new ForbiddenException('شرایط دریافت این جایزه هنوز کامل نشده است.');
      if (existing) {
        const used = await usedRewardCoupons(tx, [existing.coupon.id]);
        return { code: existing.coupon.code, used: used.has(existing.coupon.id) };
      }

      const customer = await tx.customer.upsert({ where: { userId }, create: { userId }, update: {}, select: { id: true } });
      const coupon = await tx.coupon.create({
        data: {
          code: `ONITO-${randomBytes(9).toString('hex').toUpperCase()}`,
          kind: discount.kind,
          value: discount.value,
          minPurchaseToman: discount.minPurchaseToman === null ? null : BigInt(discount.minPurchaseToman),
          maxDiscountToman: discount.maxDiscountToman === null ? null : BigInt(discount.maxDiscountToman),
          publisherId: row.publisherId,
          usageLimit: 1,
          perCustomerLimit: 1,
          restrictions: { create: { scope: 'customer', entityId: customer.id } },
          rewardClaim: { create: { medalId: rewardId, userId } },
        },
        select: { code: true },
      });
      return { code: coupon.code, used: false };
    });
  }

  async report(userId: string, rewardId: string) {
    return this.db.$transaction(async tx => {
      const row = await tx.rewardMedal.findUnique({ where: { id: rewardId } });
      if (!row || !row.reportEnabled || !rewardAvailable(row, new Date())) {
        throw new NotFoundException('گزارش این مدال در دسترس نیست.');
      }
      const activity = await getRewardActivity(tx, userId);
      if (!earnedReward(progressFor(row, activity.count))) throw new ForbiddenException('برای دریافت گزارش ابتدا این مدال را به دست بیاورید.');
      return getTableReport(tx, userId, row.publisherId);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async list(actor: AuthUser) {
    const publisherId = owner(actor);
    const medals = await this.db.rewardMedal.findMany({
      where: { publisherId },
      include: manageInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    if (!medals.length) return [];
    const usedByMedal = await rewardUsageByMedal(this.db, medals.map(medal => medal.id));
    return medals.map(row => definition(row, usedByMedal.get(row.id) ?? 0));
  }

  async publishers(actor: AuthUser) {
    if (owner(actor) !== undefined) throw new ForbiddenException('دسترسی غیرمجاز.');
    return this.db.publisher.findMany({ select: { id: true, nameFa: true }, orderBy: { nameFa: 'asc' } });
  }

  private async lockMedal(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM "reward_medals" WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.rewardMedal.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('مدال یافت نشد.');
    return row;
  }

  async save(input: RewardRuleInput, actor: AuthUser, id?: string, ip?: string) {
    const ownPublisher = owner(actor);
    if (ownPublisher && input.publisherId && input.publisherId !== ownPublisher) throw new ForbiddenException('دسترسی غیرمجاز.');

    const saved = await this.db.$transaction(async tx => {
      const existing = id ? await this.lockMedal(tx, id) : null;
      if (existing && ownPublisher && existing.publisherId !== ownPublisher) throw new NotFoundException('مدال یافت نشد.');
      if (existing?.siteManaged && ownPublisher) throw new ForbiddenException('این نشان را اونیتو مدیریت می‌کند.');
      const publisherId = ownPublisher ?? input.publisherId ?? null;
      if (existing && existing.publisherId !== publisherId) {
        throw new BadRequestException('دامنهٔ مدال قابل تغییر نیست. برای دامنهٔ دیگر یک مدال تازه بسازید.');
      }
      if (!existing && publisherId && !await tx.publisher.findUnique({ where: { id: publisherId }, select: { id: true } })) {
        throw new BadRequestException('ناشر یافت نشد.');
      }

      const criteria = [...input.criteria].sort((a, b) => a.kind.localeCompare(b.kind));
      if (existing) {
        const prior = progressFor(existing, () => 0);
        const changed = prior.length !== criteria.length || criteria.some(item =>
          !prior.some(previous => previous.kind === item.kind && previous.target === item.target));
        const previousDiscount = rewardDiscount(existing);
        const discountChanged = previousDiscount?.kind !== input.discount?.kind ||
          previousDiscount?.value !== input.discount?.value ||
          previousDiscount?.minPurchaseToman !== input.discount?.minPurchaseToman ||
          previousDiscount?.maxDiscountToman !== input.discount?.maxDiscountToman;
        if ((changed || discountChanged) && await tx.rewardClaim.count({ where: { medalId: existing.id } })) {
          throw new ConflictException('پس از صدور اولین کد، شرایط و مبلغ تخفیف این مدال قابل تغییر نیست.');
        }
      }

      const { title, description, reportEnabled, active } = input;
      const data = {
        title, description, reportEnabled, active, publisherId, criteria,
        discount: input.discount ?? Prisma.DbNull,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
      };
      const row = existing
        ? await tx.rewardMedal.update({ where: { id: existing.id }, data, include: manageInclude })
        : await tx.rewardMedal.create({
          data: { ...data, siteManaged: ownPublisher === undefined && publisherId !== null },
          include: manageInclude,
        });
      const usedCount = (await rewardUsageByMedal(tx, [row.id])).get(row.id) ?? 0;
      return { previous: existing, row: definition(row, usedCount) };
    });
    await this.audit.write({
      actor, ip, action: id ? 'UPDATE_REWARD_MEDAL' : 'CREATE_REWARD_MEDAL',
      entityKind: 'RewardMedal', entityId: saved.row.id, previousValue: saved.previous, newValue: saved.row,
    });
    return saved.row;
  }
}
