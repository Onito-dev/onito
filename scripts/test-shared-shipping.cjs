// Offline regression against the checkout grouping and real order/shipping services.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true },
}).outputText, filename);
require('reflect-metadata');
const { groupShippingLines } = require('../packages/shared-types/src/shipping.ts');
const { OrdersService } = require('../apps/backend/src/orders/orders.service.ts');
const { ShippingService } = require('../apps/backend/src/shipping/shipping.service.ts');

const product = (id, useCustomShipping = false) => ({ id, useCustomShipping,
  titleFa: id, priceToman: 100000n, originalPriceToman: null, publisherId: 'publisher',
  status: 'active', productType: 'in_stock', installmentSupported: false, paymentPlans: [], payload: {} });
const products = [product('ordinary-a'), product('ordinary-b'), product('separate-a', true), product('separate-b', true)];
const methods = [
  { id: 'shared', productId: null, baseCostToman: 30000n },
  { id: 'other-shared', productId: null, baseCostToman: 45000n },
  { id: 'separate-a', productId: 'separate-a', baseCostToman: 80000n },
  { id: 'separate-b', productId: 'separate-b', baseCostToman: 120000n },
  { id: 'free', productId: 'separate-a', baseCostToman: 90000n, pricingMode: 'free' },
  { id: 'recipient', productId: 'separate-b', baseCostToman: 90000n, pricingMode: 'recipient_pays' },
].map(method => ({ isActive: true, pricingMode: 'fixed', ...method }));
const item = (productId, shippingMethodId, quantity = 1) => ({ productId, shippingMethodId, quantity });
const actor = { id: 'user', roles: ['admin'], permissions: [] };
const captured = new Error('captured order data before persistence');

async function price(items, extra = {}, campaignAlias = false) {
  let data;
  const project = (row, select) => select ? Object.fromEntries(Object.keys(select).map(key => [key, row[key]])) : row;
  const db = {
    customer: { findUnique: async () => ({ id: 'customer' }) },
    customerAddress: { findFirst: async () => ({ id: 'address' }) },
    product: {
      findMany: async ({ where, select }) => products.filter(p => where.id.in.includes(p.id)).map(p => project(p, select)),
      findUnique: async ({ where, select }) => project(products.find(p => p.id === where.id), select),
    },
    campaign: { findMany: async () => campaignAlias ? [{ id: 'old-campaign-id', product: products[2] }] : [] },
    shippingMethod: { findUnique: async ({ where }) => methods.find(m => m.id === where.id) },
    order: { create: async args => { data = args.data; throw captured; } },
    $transaction: async callback => callback(db),
  };
  const shipping = new ShippingService(db, {}, {});
  const orders = new OrdersService(db, {}, {}, {}, shipping, {},
    { policy: async () => ({ isActive: false, percent: 0 }) }, { assertOrderable: async () => {} });
  try {
    await orders.createOnBehalf({ items, customerId: 'customer', addressId: 'address', ...extra }, actor);
    assert.fail('Expected to capture the order');
  } catch (error) {
    if (error !== captured) throw error;
  }
  return data;
}

async function main() {
  let order = await price([item('ordinary-a', 'shared', 3), item('ordinary-b', 'shared', 2)], { shippingFeeToman: 1 });
  assert.equal(order.shippingFeeToman, 30000n, 'Ordinary products pay once regardless of item method IDs or quantity');
  assert.equal(order.finalPayableToman, 530000n);
  order = await price([item('ordinary-a'), item('ordinary-b')], { shippingMethodId: 'shared' });
  assert.equal(order.shippingFeeToman, 30000n, 'Order-level fallback still pays once');
  order = await price([item('ordinary-a', 'shared'), item('ordinary-b', 'shared'),
    item('separate-a', 'separate-a', 3), item('separate-b', 'separate-b')]);
  assert.equal(order.shippingFeeToman, 230000n, 'One shared fee plus explicitly separate products');
  order = await price([item('separate-a', 'separate-a'), item('separate-a', 'separate-a', 4)]);
  assert.equal(order.shippingFeeToman, 80000n, 'Repeated product lines pay only once');
  order = await price([item('separate-a', 'free'), item('separate-b', 'recipient')]);
  assert.equal(order.shippingFeeToman, 0n, 'Free and recipient-pays add no upfront fee');
  order = await price([item('old-campaign-id', 'separate-a'), item('ordinary-a', 'shared')], {}, true);
  assert.equal(order.shippingFeeToman, 110000n, 'Legacy campaign carts retain separate shipping');
  assert.equal(order.items.create[0].productId, 'separate-a');
  await assert.rejects(price([item('ordinary-a', 'shared'), item('ordinary-b', 'other-shared')]), /ارسال مشترک/);
  await assert.rejects(price([item('ordinary-a', 'separate-a')]), /مجاز نیست/);
  await assert.rejects(price([item('separate-a', 'shared')]), /مجاز نیست/);
  await assert.rejects(price([item('separate-a', 'separate-a'), item('separate-a', 'free')]), /ارسال مشترک/);

  const cart = [item('ordinary-a'), item('ordinary-b'), item('separate-a'), item('separate-a'), item('unavailable')];
  const groups = groupShippingLines(cart, line => line.productId, line =>
    methods.filter(method => method.productId === (line.productId.startsWith('ordinary') ? null : line.productId)));
  assert.deepEqual(groups.map(group => [group.key, group.lines.length, group.separate]),
    [['shared', 2, false], ['separate-a', 2, true], ['unavailable:unavailable', 1, false]]);
  console.log('PASS: shared/custom shipping, repeated products, quantity, free/recipient-pays, campaign fallback, validation and checkout grouping.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
