// Offline regression: real plan API, cashback service and storefront calculations.
const ts = require('typescript');
const fs = require('node:fs');
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename, compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX, experimentalDecorators: true,
        emitDecoratorMetadata: true, esModuleInterop: true,
      },
    });
    module._compile(outputText, filename);
  };
}
require('reflect-metadata');
const assert = require('node:assert/strict');
const { savePaymentPlanBodySchema } = require('../packages/shared-types/src/index.ts');
const { PaymentPlansController } = require('../apps/backend/src/payment-plans/payment-plans.controller.ts');
const { OrdersService } = require('../apps/backend/src/orders/orders.service.ts');
const { CashbackService } = require('../apps/backend/src/cashback/cashback.service.ts');
const { buildCartLines, cartCashback } = require('../src/lib/pricing.ts');
const { planToConfig, resolveBackendPlan } = require('../src/lib/payment-plans.ts');

async function main() {
  const base = { nameFa: 'سه قسط', installmentCount: 3 };
  assert.equal(savePaymentPlanBodySchema.parse({ ...base, cashbackEnabled: false }).cashbackEnabled, false);
  assert.equal(savePaymentPlanBodySchema.safeParse({ ...base, cashbackEnabled: 'false' }).success, false);
  const plans = [];
  const db = { paymentPlan: {
    create: async ({ data }) => { const row = { id: String(plans.length + 1), ...data }; plans.push(row); return row; },
    findUnique: async ({ where }) => plans.find(p => p.id === where.id),
    update: async ({ where, data }) => {
      const row = plans.find(p => p.id === where.id);
      for (const [key, value] of Object.entries(data)) if (value !== undefined) row[key] = value;
      return row;
    },
  } };
  const controller = new PaymentPlansController(db, { write: async () => {} });
  const save = body => savePaymentPlanBodySchema.parse(body);
  const user = { id: 'admin' }, req = { ip: '127.0.0.1' };
  const enabled = (await controller.create(save({ ...base, slug: 'with-cashback' }), user, req)).data;
  const disabled = (await controller.create(save({ ...base, slug: 'without-cashback', cashbackEnabled: false }), user, req)).data;
  assert.equal(enabled.cashbackEnabled, true);
  assert.equal(disabled.cashbackEnabled, false);
  assert.equal(plans.length, 2, 'same installment count can carry different terms');
  const snapshot = disabled.cashbackEnabled;
  await controller.update(disabled.id, save(base), user, req);
  assert.equal(disabled.cashbackEnabled, false, 'older clients must preserve eligibility');
  await controller.update(disabled.id, save({ ...base, cashbackEnabled: true }), user, req);
  assert.equal(disabled.cashbackEnabled, true);

  // Exercise the real staff add-line path, intercepting the persistence boundary.
  const stop = new Error('captured snapshot');
  let captured;
  const orderDb = {
    order: { findUnique: async () => ({ id: 'order', paymentStatus: 'pending', items: [] }) },
    product: { findUnique: async () => ({ id: 'product', titleFa: 'بازی', status: 'active',
      priceToman: 100000n, cashbackPercent: 10 }) },
    paymentPlan: { findUnique: async () => ({ id: disabled.id, isActive: true, cashbackEnabled: false }) },
    $transaction: async callback => callback({
      orderItem: { create: async ({ data }) => { captured = data; throw stop; } },
    }),
  };
  const orders = new OrdersService(orderDb, {}, {}, {}, {}, {}, {
    policy: async () => ({ isActive: true, ratePercent: 7 }),
  }, {});
  await assert.rejects(orders.addItem('order', { productId: 'product', quantity: 1,
    installmentPlanId: disabled.id }, { id: 'admin', roles: ['admin'] }), error => error === stop);
  assert.equal(captured.cashbackEnabled, false);
  assert.equal(captured.cashbackPercent, 10, 'keep product rate separate from plan eligibility');
  await assert.rejects(orders.addItem('order', { productId: 'product', quantity: 1 },
    { id: 'admin', roles: ['admin'] }), error => error === stop);
  assert.equal(captured.cashbackEnabled, true, 'cash purchases remain eligible');

  // Existing orders keep the eligibility at sale, even after the plan is edited.
  let grants = [];
  const grantDb = {
    setting: { findUnique: async () => ({ value: { isActive: true, ratePercent: 7 } }) },
    order: { findUnique: async () => ({ id: 'order', orderNumber: '1', customerId: 'customer',
      totalItemsToman: 100000n, discountToman: 0n, finalPayableToman: 100000n,
      customer: { userId: 'user' } }) },
    paymentInstallment: { aggregate: async () => ({ _sum: { amountToman: 100000n } }) },
    orderItem: { findMany: async () => [{ lineTotalToman: 100000n, cashbackPercent: 10, cashbackEnabled: snapshot }] },
    walletTransaction: {
      aggregate: async () => ({ _sum: { amountToman: grants.reduce((sum, g) => sum + g.amountToman, 0n) } }),
      create: async ({ data }) => { grants.push(data); return data; },
    },
    wallet: { upsert: async () => {} }, notification: { create: async () => {} },
  };
  const cashback = new CashbackService(grantDb);
  const grant = (amount, key) => cashback.grant({ orderId: 'order', receivedToman: amount, sourceKey: key }, grantDb);
  assert.equal(await grant(100000n, 'disabled'), 0n, 'plan exclusion wins over product and global rates');
  assert.equal(grants.length, 0);
  grantDb.orderItem.findMany = async () => [
    { lineTotalToman: 50000n, cashbackPercent: 10, cashbackEnabled: true },
    { lineTotalToman: 50000n, cashbackPercent: 10, cashbackEnabled: false },
  ];
  assert.equal(await grant(50000n, 'first-half'), 2500n);
  assert.equal(await grant(50000n, 'second-half'), 2500n);
  assert.equal(await grant(100000n, 'over-cap'), 0n);
  grants = [];
  grantDb.orderItem.findMany = async () => [{ lineTotalToman: 100000n, cashbackPercent: 10 }];
  assert.equal(await grant(100000n, 'legacy'), 10000n, 'legacy eligibility remains enabled');

  const catalog = [enabled, { ...disabled, cashbackEnabled: false }];
  const items = catalog.map((p, i) => ({ id: String(i), quantity: 1, unitPriceToman: 50000,
    cashbackPercent: 10, installmentPlan: planToConfig(p) }));
  const lines = buildCartLines(items, item => planToConfig(resolveBackendPlan(item.installmentPlan, catalog)));
  assert.equal(cartCashback(lines, 10000).totalToman, 4500, 'coupon is shared with the excluded line');
  assert.equal(cartCashback(lines, 0).byItemId['1'], 0);
  assert.equal(resolveBackendPlan({ id: 'legacy', installmentCount: 3 }, catalog), null,
    'ambiguous legacy carts must not silently switch cashback terms');
  assert.equal(resolveBackendPlan(items[1].installmentPlan, catalog).cashbackEnabled, false);
  console.log('PASS: plan CRUD, eligibility snapshots, mixed-order cashback, cap, legacy defaults, storefront and distinct same-count plans.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
