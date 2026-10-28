// Offline service regressions. No application database, credentials or network.
const ts = require('typescript');
const fs = require('node:fs');
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
require('reflect-metadata');
const assert = require('node:assert/strict');
const { InventoryService } = require('../apps/backend/src/inventory/inventory.service.ts');
const { InstallmentsService } = require('../apps/backend/src/installments/installments.service.ts');
const { CatalogService } = require('../apps/backend/src/catalog/catalog.service.ts');
const { OrdersService } = require('../apps/backend/src/orders/orders.service.ts');
const actor = { id: 'admin', roles: ['admin'], permissions: [] };

function fixture({ imported = false, last = true, stock = 0 } = {}) {
  const order = {
    id: 'order', orderNumber: imported ? 'WP-123' : 'ON-123',
    wpOrderId: imported ? 123n : null, orderStatus: 'processing', paymentStatus: 'partially_paid',
    items: [{ product: { publisherId: 'publisher' } }],
  };
  const installments = [
    { id: 'first', status: 'paid' },
    { id: 'review', orderId: order.id, installmentNumber: 2, status: 'under_review', paymentId: 'payment', amountToman: 100n },
    ...(!last ? [{ id: 'last', status: 'pending' }] : []),
  ];
  const counts = { stockReads: 0, grants: 0, audits: 0, notifications: 0 };
  let inventory = { currentStock: stock, reservedStock: imported ? 0 : 1, minimumStock: 0 };
  const ledger = imported ? [] : [{ productId: 'product', orderId: order.id, kind: 'reserved', quantity: 1 }];
  const db = {
    order: {
      findUnique: async () => order,
      findUniqueOrThrow: async () => order,
      update: async ({ data }) => Object.assign(order, data),
    },
    orderItem: { findMany: async () => [{ productId: 'product', quantity: 1 }] },
    paymentInstallment: {
      findUnique: async () => ({ ...installments[1], order }),
      findMany: async () => installments,
      update: async ({ where, data }) => Object.assign(installments.find(i => i.id === where.id), data),
    },
    payment: { update: async ({ data }) => data },
    inventory: {
      findUnique: async () => { counts.stockReads++; return inventory; },
      update: async ({ data }) => (inventory = { ...inventory, ...data }),
    },
    inventoryTransaction: {
      findFirst: async () => ledger.at(-1) ?? null,
      create: async ({ data }) => { ledger.push(data); return data; },
    },
    product: { findUnique: async () => ({ id: 'product', publisherId: 'publisher' }) },
    orderEvent: { create: async ({ data }) => data },
    $transaction: async callback => callback(db),
  };
  const audit = { write: async () => { counts.audits++; } };
  const notifications = { notifyForOrder: async () => { counts.notifications++; } };
  const cashback = { grant: async () => { counts.grants++; } };
  const stockService = new InventoryService(db, audit);
  const service = new InstallmentsService(db, audit, notifications, cashback, stockService);
  return { db, order, counts, ledger, inventory: () => inventory, stockService, service };
}

async function main() {
  for (const last of [false, true]) {
    const f = fixture({ imported: true, last, stock: 0 });
    const result = await f.service.verify('review', { action: 'approve' }, actor);
    assert.equal(result.status, 'paid', 'imported installments can be approved with zero stock');
    assert.equal(f.order.paymentStatus, last ? 'paid' : 'partially_paid');
    assert.deepEqual(f.inventory(), { currentStock: 0, reservedStock: 0, minimumStock: 0 });
    assert.equal(f.ledger.length, 0);
    assert.deepEqual(f.counts, { stockReads: 0, grants: 1, audits: 1, notifications: 1 });
    for (const target of ['held', 'sold', 'none']) {
      await f.stockService.syncOrderStock(f.db, f.order.id, target, actor.id);
    }
    assert.equal(f.ledger.length, 0, 'imported cancellations/refunds must not manufacture warehouse stock');
    const adjusted = await f.stockService.adjust('product', { mode: 'set', quantity: 0 }, actor);
    assert.equal(adjusted.currentStock, 0, 'stocktake to zero is allowed after imported holds are released');
  }

  const rejected = fixture({ imported: true });
  await rejected.service.verify('review', { action: 'reject' }, actor);
  assert.equal(rejected.counts.stockReads, 0);
  assert.equal(rejected.counts.grants, 0);

  const native = fixture({ stock: 2 });
  await native.service.verify('review', { action: 'approve' }, actor);
  assert.deepEqual(native.inventory(), { currentStock: 1, reservedStock: 0, minimumStock: 0 });
  await native.stockService.syncOrderStock(native.db, native.order.id, 'sold', actor.id);
  assert.equal(native.ledger.length, 2, 'repeated native settlement must sell only once');
  await native.stockService.syncOrderStock(native.db, native.order.id, 'none', actor.id);
  assert.equal(native.inventory().currentStock, 2, 'native refunds still restore stock');

  const partial = fixture({ last: false, stock: 2 });
  await partial.service.verify('review', { action: 'approve' }, actor);
  assert.equal(partial.inventory().reservedStock, 1);
  assert.equal(partial.inventory().currentStock, 2);
  assert.equal(partial.ledger.length, 1, 'partial native payments preserve the existing reservation');
  const shortage = fixture({ stock: 0 });
  await assert.rejects(shortage.service.verify('review', { action: 'approve' }, actor), /موجودی انبار/);

  // Exercise both catalog endpoints and checkout with authoritative columns
  // against a stale payload and positive/untracked/zero warehouse quantities.
  let product = {
    id: 'product', slug: 'game', titleFa: 'بازی', publisherId: 'publisher', status: 'active',
    productType: 'out_of_stock', priceToman: 100n, publisher: { status: 'active' },
    payload: { inStock: true, productType: 'ready' },
    inventory: { currentStock: 100, reservedStock: 57 }, paymentPlans: [], campaigns: [],
  };
  const db = {
    product: { findMany: async () => [product], findUnique: async () => product },
    customer: { findUnique: async () => ({ id: 'customer' }) },
    order: { findUnique: async () => ({ id: 'order', paymentStatus: 'partially_paid', items: [] }) },
  };
  const cashback = { policy: async () => ({ enabled: false, percent: 0 }) };
  const catalog = new CatalogService(db, cashback);
  for (const inventory of [product.inventory, null, { currentStock: 0, reservedStock: 0 }]) {
    product = { ...product, inventory };
    assert.equal((await catalog.listProducts())[0].inStock, false);
    assert.equal((await catalog.getProduct('game')).inStock, false);
  }
  const orders = new OrdersService(db, {}, {}, {}, {}, {}, cashback, {});
  await assert.rejects(orders.create({ items: [{ productId: 'product', quantity: 1 }] }, actor), /ناموجود/);
  await assert.rejects(orders.addItem('order', { productId: 'product', quantity: 1 }, actor), /ناموجود/);
  product = { ...product, productType: 'ready', inventory: { currentStock: 100, reservedStock: 57 } };
  assert.equal((await catalog.getProduct('game')).inStock, true);
  assert.equal((await catalog.getProduct('game')).stockCount, 43);
  product.inventory = null;
  assert.equal((await catalog.getProduct('game')).inStock, true, 'ordinary untracked products stay purchasable');
  product.inventory = { currentStock: 1, reservedStock: 1 };
  assert.equal((await catalog.getProduct('game')).inStock, false, 'native reservations still reduce availability');
  console.log('Imported order stock checks passed: installment approval, refunds, native stock guards, explicit unavailability and checkout.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
