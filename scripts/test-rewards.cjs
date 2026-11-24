// Runs against a disposable PostgreSQL database after db:migrate:deploy and build:backend.
// REWARDS_TEST_DATABASE_URL=postgresql://…/onito_rewards_test node --import tsx scripts/test-rewards.cjs
require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { JwtService } = require('@nestjs/jwt');
const { FastifyAdapter } = require('@nestjs/platform-fastify');
const { AppModule } = require('../apps/backend/dist/app.module.js');
const { PrismaService } = require('../apps/backend/dist/prisma/prisma.service.js');
const { PublishersService } = require('../apps/backend/dist/publishers/publishers.service.js');
const { CouponsService } = require('../apps/backend/dist/coupons/coupons.service.js');

const url = new URL(process.env.REWARDS_TEST_DATABASE_URL || 'http://invalid');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname === '/onito_rewards_test',
  'Use an isolated local database named onito_rewards_test.');
process.env.DATABASE_URL = url.href;

async function run() {
  const adapter = new FastifyAdapter();
  const app = await NestFactory.create(AppModule, adapter, { logger: false, abortOnError: false });
  app.setGlobalPrefix('api');
  try {
    await app.init();
    const server = adapter.getInstance();
    const db = app.get(PrismaService);
    const coupons = app.get(CouponsService);
    const jwt = app.get(JwtService);
    const suffix = randomUUID();

    const [customer, participant, outsider, admin] = await Promise.all(
      ['بازیکن', 'هم‌بازی', 'کاربر دیگر', 'مدیر'].map(displayName => db.user.create({ data: { displayName } })),
    );
    const [publisher, otherPublisher] = await Promise.all(['ناشر الف', 'ناشر ب'].map((nameFa, i) =>
      db.publisher.create({ data: { nameFa, slug: `${suffix}-${i}` } })));
    const [product, otherProduct] = await Promise.all([publisher, otherPublisher].map((p, i) => db.product.create({
      data: { titleFa: p.nameFa, slug: `${suffix}-product-${i}`, publisherId: p.id, status: 'active', priceToman: 200000n,
        bggId: i === 0 ? 13n : null },
    })));
    const buyer = await db.customer.create({ data: { userId: customer.id } });
    const otherBuyer = await db.customer.create({ data: { userId: outsider.id } });
    const paid = await db.order.create({ data: {
      orderNumber: `QA-${suffix}`, customerId: buyer.id, orderStatus: 'completed', paymentStatus: 'paid',
      items: { create: [product, product].map(item => ({ productId: item.id, titleFa: item.titleFa, unitPriceToman: 200000n, lineTotalToman: 200000n })) },
    } });
    const review = await db.productReview.create({ data: { userId: customer.id, productId: product.id, rating: 5, body: 'نظر آزمون' } });
    const game = await db.communityDocument.create({ data: { id: randomUUID(), kind: 'game', slug: suffix, status: 'published', data: {} } });
    await db.communityGameProduct.create({ data: { gameId: game.id, productId: product.id } });
    const alias = `old-${suffix}`;
    await db.communityRedirect.create({ data: { kind: 'game', slug: alias, documentId: game.id } });
    const table = (slug, elapsedMs = 420000) => db.gameRoom.create({ data: {
      id: randomUUID(), hostId: customer.id, title: 'میز آزمون', gameSlug: slug, createHash: suffix, inviteCode: randomUUID(),
      inviteExpiresAt: new Date(), state: { phase: 'finished', finishedAt: Date.now(), elapsedMs,
        seats: [{ id: 'a' }, { id: 'b' }], results: [{ seatId: 'a', score: 12, winner: true }, { seatId: 'b', score: 9, winner: false }] },
      members: { create: [
        { userId: customer.id, role: 'host', name: 'بازیکن', seatId: 'a' },
        { userId: participant.id, role: 'player', name: 'هم‌بازی', seatId: 'b' },
        { userId: outsider.id, role: 'pending', name: 'کاربر دیگر' },
      ] },
    } });
    await Promise.all([table(alias), table('catan'), table('catan', 60000)]);

    const bearer = (user, roles = ['customer'], publisherId) => jwt.sign({
      sub: user.id, roles, publisherId, permissions: publisherId ? ['rewards.read', 'rewards.manage'] : [],
    });
    const token = bearer(customer);
    const outsiderToken = bearer(outsider);
    const adminToken = bearer(admin, ['admin']);
    const publisherToken = bearer(admin, ['publisher'], publisher.id);
    const anotherPublisherToken = bearer(admin, ['publisher'], otherPublisher.id);
    const request = async (method, path, auth, payload) => {
      const response = await server.inject({
        method, url: `/api/v1/rewards/${path}`,
        headers: auth ? { authorization: `Bearer ${auth}` } : undefined,
        ...(payload === undefined ? {} : { payload }),
      });
      return { status: response.statusCode, data: response.json().data };
    };

    assert.equal((await request('GET', 'me')).status, 401);
    assert.equal((await request('GET', 'manage', token)).status, 403);

    const national = '912' + String(Number(BigInt('0x' + suffix.slice(0, 8)) % 10000000n)).padStart(7, '0');
    const phone = '+98 (' + national.slice(0, 3) + ') ' + national.slice(3, 6) + '-' + national.slice(6);
    const localized = ('0' + national).replace(/\d/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
    await db.user.update({ where: { id: customer.id }, data: { phone } });
    const goldPath = 'manage/publisher-gold';
    const grant = { phone: localized, reason: 'کمک به معرفی بازی در رویداد بامبو' };
    assert.equal((await request('POST', goldPath, token, grant)).status, 403);
    assert.equal((await request('POST', goldPath, adminToken, grant)).status, 403);
    assert.equal((await request('POST', goldPath, publisherToken, grant)).status, 403);
    assert.ok(!(await request('GET', 'me', token)).data.medals.some(row => row.publisherGold));

    const staff = { id: admin.id, roles: ['admin'], permissions: [] };
    const publishers = app.get(PublishersService);
    await publishers.update(publisher.id, { nameFa: 'بامبو گیمز' }, staff);
    const firstPurchase = (await request('GET', 'me', token)).data.medals.find(row => row.artwork === 'bamboo-first-purchase');
    assert.equal(firstPurchase.title, 'اولین خرید بازی بامبو گیمز');
    assert.equal(firstPurchase.siteManaged, true);
    assert.equal(firstPurchase.earned, true);
    assert.equal(firstPurchase.discount, null);
    assert.deepEqual(firstPurchase.criteria, [{ kind: 'order', target: 1, count: 1 }]);
    assert.equal((await request('GET', 'me', outsiderToken)).data.medals.find(row => row.id === firstPurchase.id).earned, false);
    const editPurchase = { title: firstPurchase.title, description: firstPurchase.description, publisherId: publisher.id,
      criteria: [{ kind: 'order', target: 1 }], discount: null, reportEnabled: false, active: true, startsAt: null, endsAt: null };
    assert.equal((await request('PATCH', 'manage/' + firstPurchase.id, publisherToken, editPurchase)).status, 403);
    assert.equal((await request('PATCH', 'manage/' + firstPurchase.id, adminToken, editPurchase)).status, 200);
    await publishers.update(publisher.id, { nameFa: 'بامبو گیمز' }, staff);
    assert.equal(await db.rewardMedal.count({ where: { publisherId: publisher.id, siteManaged: true } }), 1);
    await db.order.update({ where: { id: paid.id }, data: { orderStatus: 'cancelled' } });
    assert.equal((await request('GET', 'me', token)).data.medals.find(row => row.id === firstPurchase.id).earned, false);
    await db.order.update({ where: { id: paid.id }, data: { orderStatus: 'completed' } });
    await db.publisherMember.create({ data: { publisherId: publisher.id, userId: admin.id } });
    assert.equal((await request('POST', goldPath, anotherPublisherToken, grant)).status, 403);
    assert.equal((await request('POST', goldPath, publisherToken, { ...grant, reason: '  ' })).status, 400);
    assert.equal((await request('POST', goldPath, publisherToken, { ...grant, phone: '099' + national.slice(2) })).status, 404);
    const grants = await Promise.all(Array.from({ length: 4 }, () => request('POST', goldPath, publisherToken, grant)));
    assert.ok(grants.every(result => result.status === 201));
    assert.equal(grants.filter(result => result.data.awarded).length, 1);
    assert.deepEqual((await request('POST', goldPath, publisherToken, { ...grant, reason: 'دلیل تازه' })).data, { awarded: false });

    const golds = (await request('GET', 'me', token)).data.medals.filter(row => row.publisherGold);
    assert.equal(golds.length, 1);
    const [gold] = golds;
    assert.equal(gold.title, 'نشان طلایی بامبو گیمز');
    assert.equal(gold.publisherGold.reason, grant.reason);
    assert.equal(gold.publisherGold.artwork, 'bamboo-games');
    assert.ok(Number.isFinite(Date.parse(gold.publisherGold.awardedAt)));
    assert.equal(gold.earned, true);
    assert.equal(gold.discount, null);
    assert.equal(gold.coupon, null);
    assert.equal(gold.reportEnabled, false);
    assert.ok(!(await request('GET', 'me', outsiderToken)).data.medals.some(row => row.publisherGold));
    assert.equal((await request('POST', 'me/' + gold.id + '/claim', token)).status, 404);
    assert.equal((await request('GET', 'me/' + gold.id + '/report', token)).status, 404);
    assert.equal(await db.auditLog.count({ where: { action: 'AWARD_PUBLISHER_GOLD', entityId: gold.id } }), 1);

    const rule = {
      title: `QA-${suffix}`, description: 'تخفیف و گزارش', active: true, startsAt: null, endsAt: null,
      criteria: [{ kind: 'order', target: 1 }, { kind: 'review', target: 1 }, { kind: 'table', target: 1 }],
      reportEnabled: true, discount: { kind: 'percentage', value: 10, minPurchaseToman: 100000, maxDiscountToman: 15000 },
    };
    assert.equal((await request('POST', 'manage', publisherToken, { ...rule, publisherId: otherPublisher.id })).status, 403);
    const created = await request('POST', 'manage', publisherToken, rule);
    assert.equal(created.status, 201);
    const { id: medalId } = created.data;
    assert.equal(created.data.publisherId, publisher.id);
    assert.ok(!(await request('GET', 'manage', anotherPublisherToken)).data.some(row => row.id === medalId));
    assert.ok((await request('GET', 'manage', adminToken)).data.some(row => row.id === medalId));
    assert.equal((await request('POST', 'manage', adminToken, { ...rule, discount: null })).data.publisherId, null);

    const mine = (await request('GET', 'me', token)).data;
    const medal = mine.medals.find(row => row.id === medalId);
    assert.equal(medal.earned, true);
    assert.deepEqual(medal.criteria.map(item => item.count), [1, 1, 2]);
    assert.deepEqual(new Set(mine.activity.map(item => item.kind)), new Set(['order', 'review', 'table']));
    assert.ok(!(await request('GET', 'me', outsiderToken)).data.activity.length);
    assert.equal((await request('GET', `me/${medalId}/report`, outsiderToken)).status, 403);
    assert.deepEqual((await request('GET', `me/${medalId}/report`, token)).data.rows.map(row => row.score), [12, 12]);
    assert.equal((await request('POST', `me/${medalId}/claim`, outsiderToken)).status, 403);

    const claims = await Promise.all(Array.from({ length: 4 }, () => request('POST', `me/${medalId}/claim`, token)));
    assert.ok(claims.every(result => result.status === 201));
    const { code } = claims[0].data;
    assert.ok(claims.every(result => result.data.code === code));
    assert.equal(await db.rewardClaim.count({ where: { medalId } }), 1);
    assert.equal((await request('PATCH', `manage/${medalId}`, anotherPublisherToken, rule)).status, 404);
    assert.equal((await request('PATCH', `manage/${medalId}`, publisherToken, { ...rule, criteria: [{ kind: 'table', target: 2 }] })).status, 409);

    const line = item => ({ productId: item.id, publisherId: item.publisherId, totalToman: 200000n });
    const lines = [line(product), line(otherProduct)];
    assert.equal((await coupons.validate(code, buyer.id, lines)).discountToman, 15000);
    await assert.rejects(coupons.validate(code, buyer.id, [line(otherProduct)]));
    await assert.rejects(coupons.validate(code, otherBuyer.id, lines));
    await db.productReview.update({ where: { id: review.id }, data: { status: 'rejected' } });
    await assert.rejects(coupons.validate(code, buyer.id, lines));
    await db.productReview.update({ where: { id: review.id }, data: { status: 'approved' } });
    await db.order.update({ where: { id: paid.id }, data: { orderStatus: 'refunded', paymentStatus: 'refunded' } });
    await assert.rejects(coupons.validate(code, buyer.id, lines));
    await db.order.update({ where: { id: paid.id }, data: { orderStatus: 'completed', paymentStatus: 'paid' } });

    const redeem = () => db.$transaction(async tx => {
      const prepared = await coupons.prepareForOrder({ code, customerId: buyer.id, lines }, tx);
      const order = await tx.order.create({ data: { orderNumber: `QA-${randomUUID()}`, customerId: buyer.id } });
      await coupons.consume({ couponId: prepared.couponId, customerId: buyer.id, orderId: order.id }, tx);
      return order.id;
    });
    const attempts = await Promise.allSettled([redeem(), redeem()]);
    const fulfilled = attempts.filter(result => result.status === 'fulfilled');
    assert.equal(fulfilled.length, 1);
    assert.equal((await request('GET', 'manage', publisherToken)).data.find(row => row.id === medalId).usedCount, 1);
    await db.order.update({ where: { id: fulfilled[0].value }, data: { orderStatus: 'cancelled', paymentStatus: 'cancelled' } });
    assert.equal((await request('GET', 'me', token)).data.medals.find(row => row.id === medalId).coupon.used, false);
    await redeem();
    await assert.rejects(redeem());
    console.log('PASS: shared activity, publisher access, private reports, concurrent claims and redemptions, checkout retry after cancellation.');
  } finally {
    await app.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
