// Run after npm run build:backend. No database, credentials or network required.
const fs = require('node:fs');
const ts = require('typescript');
// Compile workspace TS in memory; leave production files untouched.
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    fileName: filename,
  }).outputText, filename);
}
require.extensions['.css'] = module => { module.exports = {}; };
const assert = require('node:assert/strict');
const { test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { CampaignCommunity } = require('../src/components/CampaignCommunity.tsx');
const { CampaignQuotaCover } = require('../src/components/CampaignQuotaCover.tsx');
const { normalizeCampaign } = require('../src/lib/store-shapes.ts');
const { gatewayOptionsForRates } = require('../src/lib/product-gateways.ts');
const { campaignUpdateBodySchema, updateCampaignBodySchema } = require('@onito/shared-types');
const { CatalogService } = require('../apps/backend/dist/catalog/catalog.service.js');
const { CampaignsService } = require('../apps/backend/dist/campaigns/campaigns.service.js');

test('campaign edits persist report media in place and enforce publisher ownership', async () => {
  let saved;
  const existing = { id: 'campaign', publisherId: 'owner', product: { priceToman: 100 }, updates: [{ id: 'report' }], tiers: [], faqs: [], stretchGoals: [] };
  const service = new CampaignsService({ campaign: {
    findUnique: async () => existing,
    update: async query => { saved = query.data; return existing; },
  } }, { write: async () => {} });
  const report = { id: 'report', titleFa: 'گزارش ویرایش‌شده', imageUrls: ['https://example.com/image.jpg'], videoUrl: null, productionStage: 'quality', publishedAt: '2026-01-01T00:00:00Z' };
  await service.update('campaign', { termsFa: 'قوانین جدید', updates: [report] }, { id: 'admin', roles: ['admin'] });
  assert.equal(saved.termsFa, 'قوانین جدید');
  assert.deepEqual(saved.updates.update[0].where, { id: 'report' });
  assert.deepEqual(saved.updates.update[0].data.imageUrls, report.imageUrls);
  assert.equal(saved.updates.update[0].data.videoUrl, null);
  assert.equal(saved.updates.update[0].data.productionStage, 'quality');
  saved = undefined;
  await assert.rejects(() => service.update('campaign', { updates: [report] }, { id: 'other', roles: ['publisher'], publisherId: 'other-publisher' }), /دسترسی غیرمجاز/);
  assert.equal(saved, undefined);
});

test('campaign reports accept media and reject unsafe URLs or excessive image galleries', () => {
  const valid = { titleFa: 'گزارش تولید', contentFa: 'چاپ آغاز شد', imageUrls: ['https://example.com/photo.jpg'], videoUrl: 'https://example.com/production.mp4', productionStage: 'production', publishedAt: '2026-10-01T00:00:00Z' };
  assert.ok(campaignUpdateBodySchema.safeParse(valid).success);
  assert.ok(updateCampaignBodySchema.safeParse({ termsFa: 'شرایط انصراف', updates: [valid] }).success);
  assert.ok(!campaignUpdateBodySchema.safeParse({ ...valid, imageUrls: ['javascript:alert(1)'] }).success);
  assert.ok(!campaignUpdateBodySchema.safeParse({ ...valid, videoUrl: 'data:text/html,hello' }).success);
  assert.ok(!campaignUpdateBodySchema.safeParse({ ...valid, imageUrls: Array(13).fill('https://example.com/a.jpg') }).success);
  assert.ok(!campaignUpdateBodySchema.safeParse({ ...valid, productionStage: 'unknown' }).success);
});

test('both catalog entry points load public published reports and FAQs from relations', async () => {
  const queries = [];
  const row = {
    id: 'campaign', status: 'active', termsFa: 'قوانین فعلی',
    product: { id: 'product', status: 'active', priceToman: 100, paymentPlans: [] },
    publisher: { id: 'publisher', status: 'active' },
    updates: [{ id: 'live', titleFa: 'گزارش واقعی' }], faqs: [{ id: 'faq', questionFa: 'پرسش واقعی' }],
    payload: { termsFa: 'قوانین قدیمی', updates: [{ id: 'leak', isBackersOnly: true }], faqs: [] },
  };
  const prisma = {
    campaign: { findMany: async query => { queries.push(query); return [row]; }, findUnique: async query => { queries.push(query); return row; } },
    orderItem: { findMany: async () => [] },
  };
  const service = new CatalogService(prisma, { policy: async () => ({ enabled: false, percent: 0 }) });
  for (const result of [(await service.listCampaigns())[0], await service.getCampaign('slug')]) {
    assert.equal(result.termsFa, 'قوانین فعلی');
    assert.deepEqual(result.updates, row.updates);
    assert.deepEqual(result.faqs, row.faqs);
  }
  for (const query of queries) {
    assert.equal(query.include.updates.where.isBackersOnly, false);
    assert.ok(query.include.updates.where.publishedAt.lte instanceof Date);
    assert.deepEqual(query.include.updates.orderBy, { publishedAt: 'desc' });
    assert.deepEqual(query.include.faqs.orderBy, { sortOrder: 'asc' });
  }
});

test('campaign tallies include manual order quantities and keep list and detail attribution consistent', async () => {
  const product = { id: 'product', status: 'active', priceToman: 100n };
  const row = { id: 'campaign', productId: product.id, status: 'active', product, publisher: { status: 'active' } };
  const candidates = [
    { id: row.id, productId: product.id, startDate: new Date('2026-08-01'), endDate: new Date('2026-08-31') },
    { id: 'other-campaign', productId: product.id, startDate: new Date('2026-08-25'), endDate: new Date('2026-09-30') },
  ];
  const line = (quantity, customerId, date, linkage = {}) => ({
    campaignId: null, campaignTier: null, productId: product.id, quantity, lineTotalToman: 100n * BigInt(quantity),
    order: { customerId, createdAt: new Date(date) }, ...linkage,
  });
  const prisma = {
    campaign: {
      findMany: async ({ select }) => select ? candidates : [row],
      findUnique: async () => row,
    },
    orderItem: {
      findMany: async ({ where }) => {
        assert.deepEqual(where.OR, [
          { campaignId: { in: [row.id] } },
          { campaignId: null, campaignTier: { is: { campaignId: { in: [row.id] } } } },
          { campaignId: null, campaignTierId: null, productId: { in: [product.id] } },
        ]);
        assert.equal(where.lineKind, 'product');
        assert.deepEqual(where.order.is, { parentOrderId: null, orderStatus: { notIn: ['cancelled', 'refunded'] } });
        return [
          line(1, 'first', '2026-08-26', { campaignId: row.id }),
          line(3, 'first', '2026-08-05'),
          line(2, 'second', '2026-08-26', { campaignTier: { campaignId: row.id } }),
          line(4, 'ambiguous', '2026-08-27'),
          line(5, 'outside', '2026-07-30'),
          line(6, 'other', '2026-09-15'),
        ];
      },
    },
  };
  const service = new CatalogService(prisma, { policy: async () => ({ enabled: false, percent: 0 }) });
  for (const result of [(await service.listCampaigns())[0], await service.getCampaign('slug')]) {
    assert.equal(result.preordersCount, 6);
    assert.equal(result.backersCount, 2);
    assert.equal(result.raisedToman, 600);
  }
});

test('campaign covers show quota success after the campaign finishes or staff confirms it', async () => {
  const row = {
    id: 'campaign', productId: 'product',
    product: { id: 'product', status: 'active', priceToman: 100n },
    publisher: { status: 'active' },
    payload: { quotaReached: true, targetQuotaCount: 1, preordersCount: 999 },
  };
  const quantity = 5;
  const service = new CatalogService({
    campaign: { findMany: async () => [row], findUnique: async () => row },
    orderItem: { findMany: async () => [{ campaignId: row.id, quantity, lineTotalToman: 500n, order: { customerId: 'customer' } }] },
  }, { policy: async () => ({ enabled: false, percent: 0 }) });
  const past = new Date(Date.now() - 86400000);
  const future = new Date(Date.now() + 86400000);

  for (const [status, endDate, targetQuotaCount, quotaReachedManually, expected] of [
    ['active', future, 5, false, false],
    ['active', past, 5, false, true],
    ['ended', null, 4, false, true],
    ['ended', null, 6, false, false],
    ['ended', null, 0, false, false],
    ['active', future, 6, true, true],
    ['draft', past, 5, true, false],
  ]) {
    Object.assign(row, { status, endDate, targetQuotaCount, quotaReachedManually });
    for (const result of [(await service.listCampaigns())[0], await service.getCampaign('slug')]) {
      const campaign = normalizeCampaign(result);
      assert.equal(campaign.quotaReached, expected);
      assert.equal(campaign.preordersCount, quantity);
      assert.equal(campaign.targetQuotaCount, targetQuotaCount);
    }
  }

  const markup = renderToStaticMarkup(React.createElement(CampaignQuotaCover));
  assert.match(markup, /به حد نصاب رسیده/);
  assert.match(markup, /<svg[^>]+aria-hidden="true"/);
});

test('campaign staff can set or clear manual quota confirmation without changing status', async () => {
  const row = { id: 'campaign', publisherId: 'publisher', status: 'active', product: { priceToman: 100 }, quotaReachedManually: false };
  const service = new CampaignsService({ campaign: {
    findUnique: async () => row,
    update: async ({ data }) => ({ ...row, ...data }),
  } }, { write: async () => {} });
  const admin = { id: 'admin', roles: ['admin'] };
  const publisher = { id: 'user', roles: ['publisher'], publisherId: row.publisherId };
  for (const value of [true, false]) {
    const body = updateCampaignBodySchema.parse({ quotaReachedManually: value });
    const updated = await service.update(row.id, body, admin);
    assert.equal(updated.status, 'active');
    assert.equal(updated.quotaReachedManually, value);
    await assert.rejects(() => service.update(row.id, body, publisher), /تأیید دستی حد نصاب/);
    row.quotaReachedManually = value;
  }
});

test('active preorders expose linked product gateway rates and database tier prices', async () => {
  const row = {
    id: 'campaign', status: 'active',
    product: {
      id: 'product', status: 'active', productType: 'coming_soon', priceToman: 100000n,
      torobPayEnabled: true, torobPayFeePercent: null, digipayEnabled: true, digipayFeePercent: 0,
      payload: { paymentGateways: { torob_pay: 99, digipay: 99 } },
    },
    publisher: { id: 'publisher', status: 'active' },
    tiers: [{ id: 'tier', priceToman: 120000n, includesFa: ['افزونه'] }],
    payload: { tiers: [{ id: 'stale-tier', priceToman: 1 }] },
  };
  const prisma = {
    campaign: { findMany: async () => [row], findUnique: async () => row },
    orderItem: { findMany: async () => [] },
  };
  const gateway = { configured: () => true, policy: async () => ({ enabled: true, priceIncreasePercent: 5 }) };
  const service = new CatalogService(prisma, { policy: async () => ({ enabled: false, percent: 0 }) }, gateway, gateway);
  for (const result of [(await service.listCampaigns())[0], await service.getCampaign('slug')]) {
    const campaign = normalizeCampaign(result);
    assert.equal(campaign.game.isComingSoon, true);
    assert.deepEqual(campaign.game.paymentGateways, { digipay: 0, torob_pay: 5 });
    assert.equal(campaign.tiers[0].id, 'tier');
    assert.deepEqual(campaign.tiers[0].includes, ['افزونه']);
    assert.deepEqual(gatewayOptionsForRates(campaign.game.paymentGateways, campaign.tiers[0].priceToman).map(option => option.totalToman), [120000, 126000]);
  }
  row.product.digipayEnabled = false;
  assert.deepEqual((await service.getCampaign('slug')).game.paymentGateways, { torob_pay: 5 });
  row.status = 'funded';
  assert.deepEqual((await service.getCampaign('slug')).game.paymentGateways, {});
});

test('report rendering includes photos, video and terms while withholding restricted and future updates', () => {
  const html = renderToStaticMarkup(React.createElement(CampaignCommunity, { campaign: {
    termsFa: 'قوانین اختصاصی تست', faqs: [], vendorId: 'vendor', updates: [
      { id: 'public', titleFa: 'خبر عمومی تست', contentFa: 'متن گزارش', imageUrls: ['https://example.com/progress.jpg'], videoUrl: 'https://example.com/progress.mp4', productionStage: 'quality', publishedAt: '2026-01-01T00:00:00Z' },
      { id: 'restricted', titleFa: 'PRIVATE_REPORT', contentFa: 'PRIVATE_BODY', isBackersOnly: true },
      { id: 'scheduled', titleFa: 'FUTURE_REPORT', publishedAt: '2099-01-01T00:00:00Z' },
    ],
  } }));
  assert.match(html, /خبر عمومی تست/);
  assert.match(html, /کنترل کیفیت/);
  assert.match(html, /قوانین اختصاصی تست/);
  assert.match(html, /https:\/\/example.com\/progress.jpg/);
  assert.match(html, /<video[^>]+controls/);
  assert.ok(!html.includes('PRIVATE_REPORT') && !html.includes('PRIVATE_BODY') && !html.includes('FUTURE_REPORT'));
});

test('empty campaigns show honest missing-information states and usable FAQ controls', () => {
  const html = renderToStaticMarkup(React.createElement(CampaignCommunity, { campaign: { updates: [], faqs: [] } }));
  assert.match(html, /اولین گزارش هنوز منتشر نشده/);
  assert.match(html, /قوانین اختصاصی این کمپین هنوز/);
  assert.match(html, /type="search"/);
  assert.equal((html.match(/<details/g) || []).length, 6);
});
