// Real gateway services with mocked HTTP; optionally a disposable LOCAL DB fixture.
const ts = require('typescript');
const fs = require('node:fs');
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
  } }).outputText, filename);
};
require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { TorobPayClient, tomanToRial } = require('../apps/backend/src/torob-pay/torob-pay.client.ts');
const { torobPayFee, torobPaySettingsSchema } = require('../apps/backend/src/torob-pay/torob-pay.pricing.ts');
const { TorobPayService } = require('../apps/backend/src/torob-pay/torob-pay.service.ts');
const { OrdersService } = require('../apps/backend/src/orders/orders.service.ts');
const { PaymentsService } = require('../apps/backend/src/payments/payments.service.ts');
const { canPayOrder } = require('../src/lib/customer-orders.ts');
const { mapBackendOrder } = require('../src/lib/order-mapper.ts');

async function offline() {
  const { renderToStaticMarkup } = require('react-dom/server');
  const React = require('react');
  const { PaymentGatewayPicker } = require('../src/components/PaymentGatewayPicker.tsx');
  const picker = overrides => renderToStaticMarkup(React.createElement(PaymentGatewayPicker, { model: {
    isTorobPay: false, cardPayable: 1000000, finalPayable: 1050000,
    torobQuote: { eligible: true, totalToman: 1050000, feeToman: 50000, priceIncreasePercent: 5 }, ...overrides,
  } }));
  assert.equal((picker({}).match(/type="radio"/g) || []).length, 2, 'eligible buyers can choose either gateway');
  assert.equal((picker({ torobQuote: { eligible: false } }).match(/type="radio"/g) || []).length, 1, 'ineligible gateway must be hidden');
  assert.equal((picker({ hasInstallmentItems: true }).match(/type="radio"/g) || []).length, 1, 'internal installments cannot be combined with TorobPay');
  assert.match(picker({ isTorobPay: true }), /۱٬۰۵۰٬۰۰۰/);
  assert.match(picker({ isTorobPay: true }), /بارگذاری رسید لازم نیست/);
  assert.equal(torobPayFee(1000000n, 100000n, 5), 45000n);
  assert.equal(torobPayFee(101n, 0n, 0.5), 1n);
  assert.equal(torobPayFee(100n, 200n, 5), 0n);
  assert.equal(tomanToRial(12345n), 123450);
  assert.throws(() => tomanToRial(BigInt(Number.MAX_SAFE_INTEGER)));
  for (const priceIncreasePercent of [-1, 101, 0.001, '5']) assert.equal(torobPaySettingsSchema.safeParse({ priceIncreasePercent }).success, false);
  assert.equal(torobPaySettingsSchema.parse({}).enabled, false);
  assert.equal(canPayOrder({ orderStatus: 'in_review', paymentStatus: 'pending', paymentMethod: 'torob_pay' }), false);
  assert.equal(mapBackendOrder({ id: randomUUID(), paymentMethod: 'torob_pay', gatewayFeeToman: 5000, items: [], payments: [], installments: [] }).paymentMethod, 'torob_pay');
  const original = { ...process.env }, originalFetch = global.fetch;
  Object.assign(process.env, { TOROB_PAY_CLIENT_ID: 'test-client', TOROB_PAY_CLIENT_SECRET: 'test-secret', TOROB_PAY_USERNAME: 'test-user', TOROB_PAY_PASSWORD: 'test-password', TOROB_PAY_RETURN_URL: 'https://example.com/api/payments/torob-pay/callback' });
  try {
    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith('/oauth/token')) return Response.json({ access_token: 'test-access' });
      return Response.json({ successful: true, response: { eligible: true } });
    };
    const client = new TorobPayClient();
    await Promise.all([client.request('offer/v1/eligible?amount=200000'), client.request('offer/v1/eligible?amount=300000')]);
    assert.equal(calls.filter(c => c.url.endsWith('/oauth/token')).length, 1, 'concurrent eligibility checks share authentication');
    assert.equal(calls[0].options.headers.Authorization, `Basic ${Buffer.from('test-client:test-secret').toString('base64')}`);
    assert.deepEqual(JSON.parse(calls[0].options.body), { username: 'test-user', password: 'test-password' });
    assert.equal(calls[1].options.headers.Authorization, 'Bearer test-access');
    let unauthorized = true;
    global.fetch = async url => {
      if (url.endsWith('/oauth/token')) return Response.json({ access_token: 'refreshed' });
      if (unauthorized) { unauthorized = false; return Response.json({}, { status: 401 }); }
      return Response.json({ successful: true, response: { eligible: true } });
    };
    assert.equal((await client.request('offer/v1/eligible?amount=200000')).eligible, true);
    global.fetch = async () => Response.json({ successful: false, error: { message: 'secret-provider-details' } }, { status: 500 });
    await assert.rejects(client.request('payment/v1/verify', { paymentToken: 'secret-token' }), error => !error.message.includes('secret-provider-details') && !error.message.includes('secret-token'));
    const service = new TorobPayService({ setting: { findUnique: async () => ({ value: { enabled: true, priceIncreasePercent: 5 } }) } }, { configured: () => true, request: async () => { throw Error('offline'); } }, {}, {}, {});
    assert.equal((await service.eligible(100000, 10000, 10000)).eligible, false, 'gateway outage leaves card-to-card available');

    const orderId = randomUUID(), userId = randomUUID();
    const purchase = { id: randomUUID(), status: 'created', amountToman: 108002n, order: {
      id: orderId, orderStatus: 'pending_payment', gatewayFeeToman: 4501n, discountToman: 10000n, shippingFeeToman: 13500n,
      customer: { userId, user: { phone: '09123456789' } },
      address: { postalCode: '1234567890', city: 'تهران', province: 'تهران', fullAddress: 'نشانی', recipientName: 'آزمون' },
      items: [
        { id: 'a', titleFa: 'کالای اول', quantity: 3, unitPriceToman: 20000n, addonsTotalToman: 1n, lineTotalToman: 60001n },
        { id: 'b', titleFa: 'کالای دوم', quantity: 2, unitPriceToman: 20000n, addonsTotalToman: 0n, lineTotalToman: 40000n },
      ],
    } };
    const tx = { $executeRaw: async () => {}, torobPayTransaction: { findUnique: async () => purchase, update: async () => {} } };
    const requests = [];
    const gateway = new TorobPayService({ $transaction: run => run(tx) }, {
      configured: () => true,
      request: async (path, body) => {
        requests.push({ path, body });
        return body ? { paymentToken: 'token', paymentPageUrl: 'https://cpg.torobpay.com/pay/token' } : { eligible: true };
      },
    }, {}, {}, {});
    gateway.policy = async () => ({ enabled: true, priceIncreasePercent: 10 });
    assert.equal((await gateway.start(orderId, userId)).paymentPageUrl, 'https://cpg.torobpay.com/pay/token');
    const payload = requests.find(call => call.path === 'payment/v1/token').body;
    const [cart] = payload.cartList;
    assert.equal(payload.amount, 1080020);
    assert.equal(cart.totalAmount, payload.amount);
    assert.equal(payload.discountAmount, 100000);
    assert.equal(cart.shippingAmount, 135000);
    assert.deepEqual(cart.cartItems.map(({ name, count, amount }) => ({ name, count, amount })), [
      { name: 'کالای اول', count: 2, amount: 209005 },
      { name: 'کالای اول', count: 1, amount: 209006 },
      { name: 'کالای دوم', count: 2, amount: 209002 },
    ]);
    assert.equal(cart.cartItems.reduce((sum, item) => sum + item.count * item.amount, 0) + cart.shippingAmount - payload.discountAmount, payload.amount);
    purchase.amountToman -= 1n;
    requests.length = 0;
    await assert.rejects(gateway.start(orderId, userId), /جمع اقلام/);
    assert.equal(requests.length, 0, 'mismatched orders cannot reach the gateway');
  } finally { global.fetch = originalFetch; for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key]; Object.assign(process.env, original); }
  const orderId = randomUUID();
  const paymentId = randomUUID();
  const actor = { id: randomUUID(), roles: [], permissions: ['orders.update'] };
  const order = { paymentMethod: 'torob_pay', payments: [], shipments: [] };
  const cancelled = [];
  const refunded = [];
  const orders = new OrdersService(
    { order: { findUnique: async () => order } },
    { write: async () => {} },
    undefined, undefined, undefined, undefined, undefined, undefined,
    { cancelUnpaid: async (id) => { cancelled.push(id); return { id, cancelled: true }; } },
    undefined,
    { refund: async (id) => { refunded.push(id); } },
  );
  assert.equal((await orders.remove(orderId, actor)).cancelled, true);
  order.payments.push({ id: paymentId, method: 'torob_pay', status: 'succeeded' });
  await assert.rejects(orders.remove(orderId, actor), /دسترسی استرداد/);
  assert.deepEqual(refunded, []);
  const financeActor = { ...actor, permissions: [...actor.permissions, 'orders.refund'] };
  assert.equal((await orders.remove(orderId, financeActor)).cancelled, true);
  assert.deepEqual(cancelled, [orderId]);
  assert.deepEqual(refunded, [paymentId]);

  const transactionId = randomUUID();
  const publisherId = randomUUID();
  const cancelledOrder = {
    id: orderId, paymentMethod: 'torob_pay', orderStatus: 'cancelled',
    customer: { userId: actor.id }, items: [{ product: { publisherId } }], payments: [],
  };
  const detailQueries = [];
  const detailOrders = new OrdersService({
    order: { findUnique: async () => cancelledOrder },
    torobPayTransaction: {
      findUnique: async query => {
        detailQueries.push(query);
        return { id: transactionId };
      },
    },
  });
  const publisher = { id: randomUUID(), roles: ['publisher'], permissions: [], publisherId };
  assert.equal((await detailOrders.get(orderId, publisher)).torobPayTransactionId, transactionId);
  await assert.rejects(detailOrders.get(orderId, { ...publisher, publisherId: randomUUID() }), /دسترسی غیرمجاز/);
  assert.deepEqual(detailQueries, [{ where: { orderId }, select: { id: true } }]);
  console.log('PASS offline: currency, rounding, policy validation, mapping, receipt isolation, authentication, eligibility, token prices, manual cancellation permissions and transaction IDs in authorized order details.');
}

async function database() {
  if (fs.existsSync('apps/backend/.env')) process.loadEnvFile('apps/backend/.env');
  assert(['localhost', '127.0.0.1', '[::1]'].includes(new URL(process.env.DATABASE_URL).hostname), 'database test is LOCAL ONLY');
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  const key = randomUUID();
  const orderIds = [];
  let user, publisher, product, campaign, shipping;
  const calls = [], stock = [], grants = [];
  const remoteStates = new Map();
  let failToken = false, failSettle = false, wrongAmount = false, wrongIdentity = false, failLocalRefund = false;
  process.env.TOROB_PAY_RETURN_URL = 'https://example.com/api/payments/torob-pay/callback';
  const client = { configured: () => true, request: async (path, body) => {
    calls.push({ path, body });
    if (path.startsWith('offer/')) return { eligible: true };
    if (path.endsWith('/token')) {
      if (failToken) throw Error('network response lost');
      remoteStates.set(body.transactionId, { status: 'PENDING', amount: body.amount, transactionId: body.transactionId });
      return { paymentToken: body.transactionId, paymentPageUrl: `https://cpg.torobpay.com/pay/${body.transactionId}` };
    }
    const token = body?.paymentToken ?? new URLSearchParams(path.split('?')[1]).get('paymentToken');
    const remote = remoteStates.get(token);
    assert(remote, `unknown test token: ${token}`);
    if (path.includes('/status')) return { ...remote, ...(wrongAmount ? { amount: remote.amount + 10 } : {}), ...(wrongIdentity ? { transactionId: randomUUID() } : {}) };
    if (path.endsWith('/verify')) remote.status = 'VERIFY';
    if (path.endsWith('/settle')) { if (failSettle) throw Error('settle outage'); remote.status = 'SETTLE'; }
    if (/\/(cancel|revert)$/.test(path)) remote.status = 'REVERT';
    return { transactionId: remote.transactionId };
  } };
  const inventory = { assertOrderable: async () => {}, syncOrderStock: async (_tx, id, state) => { stock.push({ id, state }); } };
  const cashback = { policy: async () => ({ isActive: false, ratePercent: 0 }), grant: async data => { grants.push(data); }, reverse: async () => { if (failLocalRefund) throw Error('local refund outage'); } };
  const notifications = { notifyForOrder: async () => {} }, audit = { write: async () => {} };
  const gateway = new TorobPayService(db, client, inventory, cashback, notifications);
  gateway.policy = async () => ({ enabled: true, priceIncreasePercent: 5 });
  const payments = new PaymentsService(db, audit, notifications, cashback, inventory, gateway);
  const orders = new OrdersService(db, audit, { generateForOrderItems: async () => {}, applyDiscountToSchedule: async () => {} },
    { prepareForOrder: async () => ({ discount: 10000n, couponId: key }), consume: async () => {} },
    { feeForMethod: async () => 10000n, createForOrder: async () => ({ id: key }) }, notifications, cashback, inventory, gateway, undefined, payments);
  try {
    user = await db.user.create({ data: { email: `torob-pay-${key}@example.invalid`, phone: `09${Date.now().toString().slice(-9)}`, fullName: 'آزمون ترب‌پی', customer: { create: { addresses: { create: { recipientName: 'مشتری آزمون', phone: '09123456789', province: 'تهران', city: 'تهران', postalCode: '1234567890', fullAddress: 'نشانی آزمون' } } } } }, include: { customer: { include: { addresses: true } } } });
    publisher = await db.publisher.create({ data: { slug: `torob-pay-${key}`, nameFa: 'ناشر آزمون' } });
    product = await db.product.create({ data: { publisherId: publisher.id, slug: `torob-pay-${key}`, titleFa: 'بازی آزمون', status: 'active', productType: 'coming_soon', priceToman: 100000n } });
    campaign = await db.campaign.create({ data: { publisherId: publisher.id, productId: product.id, slug: `torob-pay-${key}`, titleFa: 'پیش‌خرید آزمون', status: 'active' } });
    shipping = await db.shippingMethod.create({ data: { nameFa: 'ارسال آزمون', baseCostToman: 10000n } });
    const actor = { id: user.id, roles: ['customer'], permissions: [] };
    const body = { paymentMethod: 'torob_pay', expectedPayableToman: 104500, couponCode: 'TEST', addressId: user.customer.addresses[0].id,
      recipientName: 'مشتری آزمون', items: [{ productId: product.id, campaignId: campaign.id, quantity: 1, shippingMethodId: shipping.id }] };
    const create = async (overrides = {}) => {
      const order = await orders.create({ ...body, ...overrides }, actor);
      orderIds.push(order.id); return order;
    };
    const before = await db.order.count({ where: { customerId: user.customer.id } });
    await assert.rejects(create({ expectedPayableToman: 1 }), /قیمت/);
    await assert.rejects(create({ walletFirstInstallment: true }), /ترب/);
    await assert.rejects(create({ items: [{ ...body.items[0], installmentPlanId: randomUUID() }] }), /ترب/);
    await assert.rejects(create({ items: [{ ...body.items[0], campaignId: undefined }] }), /به‌زودی/);
    assert.equal(await db.order.count({ where: { customerId: user.customer.id } }), before, 'refused quotes create no order');
    const quote = await gateway.eligible(100000, 10000, 10000, [{ productId: campaign.id, baseToman: 100000 }]);
    assert.equal(quote.eligible, true);
    assert.equal(quote.totalToman, body.expectedPayableToman);
    const order = await create();
    assert.equal((await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } })).campaignId, campaign.id);
    assert.equal(order.gatewayFeeToman, 4500n);
    assert.equal(order.finalPayableToman, 104500n);
    assert.equal(order.paymentStatus, 'pending');
    assert.equal(order.paymentMethod, 'torob_pay');
    assert.equal(await db.paymentInstallment.count({ where: { orderId: order.id } }), 0, 'TorobPay does not create internal installments');
    await assert.rejects(gateway.start(order.id, randomUUID()), /یافت/);
    gateway.policy = async () => ({ enabled: true, priceIncreasePercent: 10 });
    const starts = await Promise.all([gateway.start(order.id, user.id), gateway.start(order.id, user.id)]);
    assert.equal(starts[0].paymentPageUrl, starts[1].paymentPageUrl);
    assert.equal(calls.filter(c => c.path.endsWith('/token')).length, 1, 'real PostgreSQL lock prevents duplicate remote purchases');
    const payload = calls.find(c => c.path.endsWith('/token')).body;
    assert.equal(payload.amount, 1045000);
    assert.equal(payload.cartList[0].cartItems.reduce((sum, i) => sum + i.count * i.amount, 0) + payload.cartList[0].shippingAmount - payload.discountAmount, payload.amount);
    assert.equal(payload.paymentMethodTypeDto, 'ONLINE_CREDIT');
    assert.equal(payload.postalCode, '1234567890');
    await assert.rejects(orders.uploadReceipt(order.id, { receiptImageUrl: '/test.png' }, actor), /درگاه/);
    await assert.rejects(orders.addItem(order.id, { productId: product.id, quantity: 1 }, { ...actor, roles: ['admin'] }), /درگاه/);
    wrongAmount = true;
    await assert.rejects(gateway.reconcile(order.id), /مبلغ/);
    assert.equal(await db.payment.count({ where: { orderId: order.id } }), 0);
    wrongAmount = false; wrongIdentity = true;
    await assert.rejects(gateway.reconcile(order.id), /شناسه/);
    wrongIdentity = false; failSettle = true;
    await assert.rejects(gateway.reconcile(order.id), /outage/);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'pending');
    failSettle = false;
    await Promise.all([gateway.callback(payload.transactionId), gateway.reconcile(order.id), gateway.callback(payload.transactionId)]);
    assert.equal(await db.payment.count({ where: { orderId: order.id, status: 'succeeded' } }), 1);
    assert.equal(grants.length, 1, 'callback retries never duplicate cashback');
    assert.equal(stock.filter(s => s.id === order.id && s.state === 'sold').length, 1);
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const admin = { ...actor, roles: ['admin'] };
    await assert.rejects(orders.remove(order.id, { ...actor, permissions: ['orders.update'] }), /دسترسی استرداد/);
    assert.equal(remoteStates.get(payload.transactionId).status, 'SETTLE');
    failLocalRefund = true;
    await assert.rejects(orders.remove(order.id, admin), /local refund outage/);
    assert.equal((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status, 'succeeded', 'failed local refund rolls back DB state');
    assert.equal(remoteStates.get(payload.transactionId).status, 'REVERT', 'provider refund already succeeded');
    failLocalRefund = false;
    assert.equal((await orders.remove(order.id, admin)).cancelled, true);
    const refundedOrder = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.equal(refundedOrder.paymentStatus, 'refunded');
    assert.equal(refundedOrder.orderStatus, 'refunded');
    assert.equal(remoteStates.get(payload.transactionId).status, 'REVERT');
    await assert.rejects(payments.refund(payment.id, actor), /موفق/);
    gateway.policy = async () => ({ enabled: true, priceIncreasePercent: 5 });
    const rejected = await create(); await gateway.start(rejected.id, user.id);
    const rejectedTx = await db.torobPayTransaction.findUniqueOrThrow({ where: { orderId: rejected.id } });
    remoteStates.get(rejectedTx.id).status = 'REVERT';
    await gateway.reconcile(rejected.id);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: rejected.id } })).orderStatus, 'cancelled');
    const unknown = await create(); failToken = true;
    assert.match((await gateway.start(unknown.id, user.id)).error, /قطعی/);
    await assert.rejects(gateway.start(unknown.id, user.id), /مجدد/);
    const abandoned = await create(); await orders.remove(abandoned.id, admin);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: abandoned.id } })).orderStatus, 'cancelled');
    console.log('PASS local DB: authoritative fee/coupon/shipping, quote mismatch, method isolation, real concurrent start/callback locks, payload totals, identity/amount checks, settle retry, exactly-once payment/cashback, refund, failed payment, ambiguous token and abandoned order cancellation.');
  } finally {
    // Delete only records whose exact IDs were created by this run.
    for (const id of orderIds) {
      await db.torobPayTransaction.deleteMany({ where: { orderId: id } });
      await db.payment.deleteMany({ where: { orderId: id } });
      await db.orderEvent.deleteMany({ where: { orderId: id } });
      await db.orderItem.deleteMany({ where: { orderId: id } });
      await db.order.delete({ where: { id } });
    }
    if (campaign) await db.campaign.delete({ where: { id: campaign.id } });
    if (product) await db.product.delete({ where: { id: product.id } });
    if (publisher) await db.publisher.delete({ where: { id: publisher.id } });
    if (shipping) await db.shippingMethod.delete({ where: { id: shipping.id } });
    if (user) await db.user.delete({ where: { id: user.id } });
    await db.$disconnect();
  }
}

offline().then(() => process.argv.includes('--database') ? database() : undefined).catch(error => { console.error(error); process.exitCode = 1; });
