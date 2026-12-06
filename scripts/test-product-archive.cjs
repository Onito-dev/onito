// Offline regression: archive/restore real services against an in-memory store.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
require('reflect-metadata');
const { ProductsService } = require('../apps/backend/src/products/products.service.ts');
const { ReportsService } = require('../apps/backend/src/reports/reports.service.ts');
const { CatalogService } = require('../apps/backend/src/catalog/catalog.service.ts');
const admin = { id: 'admin', roles: ['admin'], permissions: [] };
const publisher = { id: 'publisher-user', roles: ['publisher'], publisherId: 'publisher', permissions: [] };

// Minimal Prisma filter evaluation, including relation scopes on mixed orders.
function matches(row, where = {}) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return value.some(filter => matches(row, filter));
    if (key === 'AND') return value.every(filter => matches(row, filter));
    const actual = row[key];
    if (value && typeof value === 'object') {
      if ('not' in value) return actual !== value.not;
      if ('in' in value) return value.in.includes(actual);
      if ('notIn' in value) return !value.notIn.includes(actual);
      if ('contains' in value) return String(actual ?? '').includes(value.contains);
      if ('some' in value) return actual.some(child => matches(child, value.some));
      return actual != null && matches(actual, value);
    }
    return actual === value;
  });
}

async function main() {
  const products = [
    ['live', 'active', 'publisher'], ['target', 'active', 'publisher'],
    ['draft', 'draft', 'publisher'], ['other', 'active', 'other-publisher'],
  ].map(([id, status, publisherId]) => ({
    id, status, publisherId, titleFa: `game ${id}`, priceToman: 100n,
    publisher: { nameFa: publisherId, status: 'active' },
    categoryNames: [], mechanismNames: [], paymentPlans: [], shippingMethods: [],
  }));
  const order = { id: 'mixed', parentOrderId: null, orderNumber: '1', orderStatus: 'completed', paymentStatus: 'paid', createdAt: new Date() };
  const items = [products[0], products[1], products[3]].map((product, i) => ({
    id: `item-${i}`, productId: product.id, product, orderId: order.id, order,
    lineKind: 'product', quantity: i + 1, lineTotalToman: BigInt((i + 1) * 100),
    hasAddons: true, addonLines: [{ titleFa: 'addon', quantity: i + 1, priceToman: 10n }],
  }));
  order.items = items;
  const cancelled = { ...order, id: 'cancelled', orderStatus: 'cancelled' };
  items.push({ ...items[1], id: 'cancelled-item', orderId: cancelled.id, order: cancelled });
  const paymentShell = { ...order, id: 'legacy-payment', parentOrderId: order.id };
  items.push({ ...items[0], id: 'shell-item', orderId: paymentShell.id, order: paymentShell });
  const auditEntries = [];
  const db = {
    product: {
      findMany: async ({ where, skip = 0, take = Infinity }) => products.filter(p => matches(p, where)).slice(skip, skip + take),
      count: async ({ where }) => products.filter(p => matches(p, where)).length,
      findUnique: async ({ where }) => {
        const row = products.find(p => matches(p, where));
        return row ? { ...row } : null;
      },
      findFirst: async ({ where }) => products.find(p => matches(p, where)) ?? null,
      update: async ({ where, data }) => Object.assign(products.find(p => matches(p, where)), data),
    },
    orderItem: {
      groupBy: async ({ where }) => {
        const grouped = new Map();
        for (const item of items.filter(it => matches(it, where))) {
          const group = grouped.get(item.productId) ?? {
            productId: item.productId, _sum: { quantity: 0, lineTotalToman: 0n }, _count: { _all: 0 },
          };
          group._sum.quantity += item.quantity;
          group._sum.lineTotalToman += item.lineTotalToman;
          group._count._all++;
          grouped.set(item.productId, group);
        }
        return [...grouped.values()];
      },
      findMany: async ({ where }) => items.filter(it => matches(it, where)),
    },
    paymentInstallment: { aggregate: async () => ({ _sum: { amountToman: 0n }, _count: 0 }) },
    productPaymentPlan: { findMany: async () => [] },
    shippingMethod: { findMany: async () => [] },
    approvalRequest: { updateMany: async () => ({ count: 0 }) },
    $transaction: async fn => fn(db),
  };
  const service = new ProductsService(db, { write: async entry => auditEntries.push(entry) });
  const reports = new ReportsService(db, {});
  const before = await reports.productSales(admin, {});
  assert.equal(before.totals.totalQuantity, 6);
  assert.equal(before.totals.ordersCount, 1, 'one purchase containing several products is counted once');

  await service.remove('target', admin);
  assert.equal((await service.get('target', admin)).status, 'archived', 'archive remains editable for recovery');
  assert.equal((await service.list({}, admin)).total, 3);
  assert.equal((await service.list({ search: 'target' }, admin)).total, 0, 'search must not reveal archived products');
  assert.deepEqual((await service.list({ status: 'archived' }, admin)).data.map(p => p.id), ['target']);
  assert.deepEqual((await service.list({ status: 'draft' }, admin)).data.map(p => p.id), ['draft']);
  assert.equal((await service.list({ status: '' }, admin)).total, 3);
  assert.equal((await service.list({ pageSize: 1, page: 2 }, admin)).totalPages, 3);
  assert.equal((await service.list({}, publisher)).total, 2, 'publisher counts exclude archive and other publishers');
  assert.equal((await service.list({ status: 'archived' }, { ...publisher, publisherId: 'other-publisher' })).total, 0);
  await assert.rejects(service.remove('live', { ...publisher, publisherId: 'other-publisher' }), /دسترسی/);

  const after = await reports.productSales(admin, {});
  assert.deepEqual(after.rows.map(row => row.productId).sort(), ['live', 'other']);
  assert.equal(after.totals.totalQuantity, 4);
  assert.equal(after.totals.salesToman, 400);
  assert.equal(after.totals.addonsQuantity, 4);
  assert.equal(after.totals.cancelledQuantity, 0);
  assert.equal((await reports.productSales(admin, { productId: 'target' })).totals.totalQuantity, 0);
  await assert.rejects(reports.productInstallments(admin, { productId: 'target' }), /محصول یافت نشد/);
  const own = await reports.productSales(publisher, { publisherId: 'other-publisher' });
  assert.deepEqual(own.rows.map(row => row.productId), ['live'], 'mixed orders cannot leak other publishers');
  assert.equal(own.totals.salesToman, 100);
  assert.equal(own.rows[0].customerOrders.length, 1);
  assert.deepEqual((await reports.productSales(publisher, { productId: 'other' })).rows, []);
  await assert.rejects(
    reports.productSales({ ...publisher, publisherId: undefined }, { publisherId: 'other-publisher' }),
    /حساب کاربری به ناشر متصل نیست/
  );
  assert.deepEqual((await reports.productSales(admin, { productId: 'live' })).rows.map(row => row.productId), ['live']);

  // A linked campaign must not provide another public route to an archived product.
  const campaign = { id: 'campaign', slug: 'campaign', status: 'active', publisher: { status: 'active' }, product: products[1] };
  db.campaign = {
    findUnique: async () => campaign,
    findMany: async ({ where }) => [campaign].filter(row => matches(row, where)),
  };
  const catalog = new CatalogService(db, { policy: async () => ({}) });
  catalog.preorderStats = async () => new Map();
  catalog.presentCampaign = record => record;
  await assert.rejects(catalog.getCampaign('campaign'), /کمپین یافت نشد/);
  assert.equal((await catalog.listCampaigns()).length, 0);

  await service.update('target', { status: 'active' }, admin);
  assert.equal((await service.list({}, admin)).total, 4);
  assert.equal((await service.list({ status: 'archived' }, admin)).total, 0);
  const restored = await reports.productSales(admin, {});
  assert.deepEqual(restored.totals, before.totals, 'restoring includes preserved sales, addons and cancelled counts again');
  assert.equal((await catalog.listCampaigns()).length, 1);
  assert.equal((await catalog.getCampaign('campaign')).id, 'campaign');
  assert.equal(items.length, 5, 'archive/restore preserves historical order lines, including retained payment source records');
  assert.deepEqual(auditEntries.map(entry => entry.action), ['DELETE_PRODUCT', 'UPDATE_PRODUCT']);
  console.log('Product archive checks passed: default lists, search, pagination, publisher isolation, mixed-order sales totals, explicit reports, public campaigns and restore.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
