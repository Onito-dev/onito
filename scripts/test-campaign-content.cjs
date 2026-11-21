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
