const ts = require('typescript');
const fs = require('node:fs');
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true },
}).outputText, filename);
require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { DigipayClient, DigipayApiError, digipayRial } = require('../apps/backend/src/digipay/digipay.client.ts');
const { DigipayService } = require('../apps/backend/src/digipay/digipay.service.ts');
const { digipaySettingsSchema, digipayFee } = require('../apps/backend/src/digipay/digipay.pricing.ts');
const { digipayCallbackSchema } = require('../apps/backend/src/digipay/digipay.controller.ts');
const { OrdersService } = require('../apps/backend/src/orders/orders.service.ts');
const { PaymentsService } = require('../apps/backend/src/payments/payments.service.ts');
const { mapBackendOrder } = require('../src/lib/order-mapper.ts');
const { canPayOrder } = require('../src/lib/customer-orders.ts');

async function offline() {
  assert.equal(digipayRial(104500n), 1045000);
  assert.throws(() => digipayRial(BigInt(Number.MAX_SAFE_INTEGER)));
  assert.equal(digipayFee(100000n, 10000n, 5), 4500n);
  for (const value of [-1, 101, 0.001, '5']) assert.equal(digipaySettingsSchema.safeParse({ priceIncreasePercent: value }).success, false);
  assert.deepEqual(digipaySettingsSchema.parse({}), { enabled: false, priceIncreasePercent: 0 });
  const callback = { purchaseId: randomUUID(), state: 'a'.repeat(64), providerId: randomUUID(), amount: '1045000', type: '13', trackingCode: '14212206401785573880949' };
  assert.equal(digipayCallbackSchema.parse(callback).trackingCode, callback.trackingCode);
  assert.equal(digipayCallbackSchema.safeParse({ ...callback, trackingCode: 14212206401785573880949 }).success, false, 'large numeric identifiers must be rejected');
  assert.equal(digipayCallbackSchema.safeParse({ purchaseId: callback.purchaseId, state: callback.state }).success, true, 'empty GET returns can still be correlated');
  assert.equal(mapBackendOrder({ id: callback.purchaseId, paymentMethod: 'digipay', paymentStatus: 'refund_pending', items: [], payments: [], installments: [] }).paymentStatus, 'refund_pending');
  assert.equal(canPayOrder({ paymentMethod: 'digipay', orderStatus: 'in_review', paymentStatus: 'pending' }), false);
  const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
  const { PaymentGatewayPicker } = require('../src/components/PaymentGatewayPicker.tsx');
  const quote = { eligible: true, totalToman: 1050000, feeToman: 50000, priceIncreasePercent: 5 };
  const picker = model => renderToStaticMarkup(React.createElement(PaymentGatewayPicker, { model: { cardPayable: 1000000, finalPayable: 1050000, torobQuote: quote, digiQuote: quote, ...model } }));
  assert.equal((picker({}).match(/type="radio"/g) || []).length, 3);
  assert.equal((picker({ digiQuote: null }).match(/type="radio"/g) || []).length, 2);
  assert.equal((picker({ hasInstallmentItems: true }).match(/type="radio"/g) || []).length, 1);
  assert.match(picker({ isDigipay: true, paymentGateway: 'digipay' }), /دیجی‌پی ۱٬۰۵۰٬۰۰۰/);
  const originalFetch = global.fetch, originalEnv = { ...process.env };
  Object.assign(process.env, { DIGIPAY_CLIENT_ID: 'client', DIGIPAY_CLIENT_SECRET: 'secret', DIGIPAY_USERNAME: 'user', DIGIPAY_PASSWORD: 'password', DIGIPAY_RETURN_URL: 'https://example.com/api/payments/digipay/callback' });
  try {
    let calls = [], rejectRefresh = false, unauthorized = false;
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith('/oauth/token')) {
        assert(options.body instanceof FormData);
        assert.equal(options.headers.Authorization, `Basic ${Buffer.from('client:secret').toString('base64')}`);
        if (options.body.get('grant_type') === 'refresh_token' && rejectRefresh) return Response.json({}, { status: 401 });
        return Response.json({ access_token: 'access', refresh_token: 'refresh', expires_in: 3600 });
      }
      if (unauthorized) { unauthorized = false; return Response.json({}, { status: 401 }); }
      return Response.json({ result: { status: 0 }, ticket: 'ticket', redirectUrl: 'https://www.mydigipay.com/web-pay/ticket' });
    };
    const client = new DigipayClient();
    await Promise.all([client.request('tickets/business?type=11', {}), client.request('tickets/business?type=11', {})]);
    assert.equal(calls.filter(c => c.url.endsWith('/oauth/token')).length, 1);
    assert.equal(calls[0].options.body.get('grant_type'), 'password');
    assert.equal(calls[0].options.body.get('username'), 'user');
    assert.equal(calls[1].options.headers.Agent, 'WEB');
    assert.match(calls[1].options.headers['Digipay-Version'], /^\d{4}-\d{2}-\d{2}$/);
    unauthorized = true; rejectRefresh = true;
    await client.request('tickets/business?type=11', {});
    assert(calls.some(c => c.options.body instanceof FormData && c.options.body.get('grant_type') === 'refresh_token'));

    const userId = randomUUID();
    const purchase = { id: randomUUID(), status: 'created', amountToman: 104500n, callbackNonce: 'a'.repeat(64), order: {
      orderStatus: 'pending_payment', gatewayFeeToman: 4500n,
      customer: { userId, user: { phone: '09123456789' } },
      items: [{ productId: randomUUID(), quantity: 2, product: { sku: 'GAME-1', publisher: { nameFa: 'ناشر' } } }],
    } };
    const tx = { $executeRaw: async () => {}, digipayTransaction: { findUnique: async () => purchase, update: async () => {} } };
    const gateway = new DigipayService({ $transaction: run => run(tx) }, client, {}, {}, {});
    gateway.policy = async () => ({ enabled: true, priceIncreasePercent: 5 });
    assert.equal((await gateway.start(randomUUID(), userId)).paymentPageUrl, 'https://www.mydigipay.com/web-pay/ticket');
    const payload = JSON.parse(calls.at(-1).options.body);
    assert.equal(payload.amount, 1045000);
    assert.deepEqual(payload.basketDetailsDto.items, [{ productCode: 'GAME-1', brand: 'ناشر', productType: 1, count: 2 }]);

    global.fetch = async () => Response.json({ result: { status: 9009, message: 'secret-details' } }, { status: 422 });
    await assert.rejects(client.request('purchases/verify?type=13', {}), error => error instanceof DigipayApiError && error.code === 9009 && !error.message.includes('secret-details'));
  } finally { global.fetch = originalFetch; for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key]; Object.assign(process.env, originalEnv); }
  console.log('PASS offline: UPG authentication, refresh/fallback, headers, business errors, currency, callback schema/large IDs, three gateway choices, fee and refund mapping.');
}

async function database() {
  if (fs.existsSync('apps/backend/.env')) process.loadEnvFile('apps/backend/.env');
  assert(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(process.env.DATABASE_URL).hostname), 'LOCAL test database only');
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient(), key = randomUUID(), ids = [], calls = [], stock = [], grants = [], reversed = [];
  const purchases = new Map(), refunds = new Map();
  let user, publisher, product, campaign, shipping, failVerify = false, wrongAmount = false, wrongIdentity = false, loseTicket = false, loseRefund = false, failLocalRefund = false, refundConflict = false;
  process.env.DIGIPAY_RETURN_URL = 'https://example.com/api/payments/digipay/callback';
  const client = { configured: () => true, request: async (path, body) => {
    calls.push({ path, body });
    if (path.startsWith('tickets/')) {
      const trackingCode = `14212206401785573880949${purchases.size}`;
      purchases.set(body.providerId, { ...body, trackingCode });
      if (loseTicket) throw Error('lost ticket response');
      return { ticket: `v2:${body.providerId}`, redirectUrl: `https://www.mydigipay.com/web-pay/${body.providerId}` };
    }
    if (path.startsWith('purchases/verify')) {
      if (failVerify) throw Error('verify unavailable');
      const p = purchases.get(body.providerId); assert(p);
      if (p.terminalError) throw new DigipayApiError(9009, 422);
      const type = Number(new URLSearchParams(path.split('?')[1]).get('type'));
      return { providerId: wrongIdentity ? randomUUID() : p.providerId, trackingCode: p.trackingCode, amount: p.amount + (wrongAmount ? 1 : 0), paymentGateway: ({ 5: 4, 11: 3, 13: 10, 24: 4 })[type] };
    }
    if (path.startsWith('purchases/deliver')) return {};
    if (path.startsWith('refunds?')) {
      assert(!refunds.has(body.providerId), 'test detects duplicate POSTs');
      refunds.set(body.providerId, { ...body, trackingCode: `refund-${refunds.size}`, status: 2, resultCode: 0 });
      if (refundConflict) { refunds.get(body.providerId).status = 0; refunds.get(body.providerId).amount -= 10; throw new DigipayApiError(6024, 422); }
      if (loseRefund) throw Error('lost refund response');
      return { trackingCode: refunds.get(body.providerId).trackingCode };
    }
    if (path.startsWith('refunds/')) {
      const id = decodeURIComponent(path.split('/')[1].split('?')[0]);
      const refund = [...refunds.values()].find(r => r.providerId === id || r.trackingCode === id);
      if (!refund) throw new DigipayApiError(1121, 422);
      return { ...refund };
    }
    throw Error(`Unexpected API ${path}`);
  } };
  const inventory = { assertOrderable: async () => {}, syncOrderStock: async (_tx, id, status) => stock.push({ id, status }) };
  const cashback = { policy: async () => ({ isActive: false, ratePercent: 0 }), grant: async data => grants.push(data), reverse: async data => { if (failLocalRefund) throw Error('refund DB failure'); reversed.push(data); } };
  const notifications = { notifyForOrder: async () => {} }, audit = { write: async () => {} };
  const digi = new DigipayService(db, client, inventory, cashback, notifications);
  digi.policy = async () => ({ enabled: true, priceIncreasePercent: 5 });
  const orders = new OrdersService(db, audit, { generateForOrderItems: async () => {}, applyDiscountToSchedule: async () => {} },
    { prepareForOrder: async () => ({ couponId: key, discount: 10000n }), consume: async () => {} },
    { feeForMethod: async () => 10000n, createForOrder: async () => ({ id: key }) }, notifications, cashback, inventory, {}, digi);
  try {
    user = await db.user.create({ data: { email: `digipay-${key}@example.invalid`, phone: `09${Date.now().toString().slice(-9)}`, customer: { create: { addresses: { create: { recipientName: 'آزمون', phone: '09123456789', city: 'تهران', province: 'تهران', postalCode: '1234567890', fullAddress: 'نشانی آزمون' } } } } }, include: { customer: { include: { addresses: true } } } });
    publisher = await db.publisher.create({ data: { slug: `digi-${key}`, nameFa: 'ناشر آزمون' } });
    product = await db.product.create({ data: { slug: `digi-${key}`, titleFa: 'بازی آزمون', publisherId: publisher.id, status: 'active', priceToman: 100000n } });
    campaign = await db.campaign.create({ data: { slug: `digi-${key}`, titleFa: 'کمپین آزمون', publisherId: publisher.id, productId: product.id,
      status: 'active', tiers: { create: { titleFa: 'تیِر آزمون', priceToman: 120000n } } }, include: { tiers: true } });
    shipping = await db.shippingMethod.create({ data: { nameFa: 'ارسال آزمون' } });
    const actor = { id: user.id, roles: ['admin'], permissions: [] };
    const body = { paymentMethod: 'digipay', expectedPayableToman: 104500, addressId: user.customer.addresses[0].id, couponCode: 'TEST', items: [{ productId: product.id, quantity: 1, shippingMethodId: shipping.id }] };
    const create = async extra => { const order = await orders.create({ ...body, ...extra }, actor); ids.push(order.id); return order; };
    await assert.rejects(create({ expectedPayableToman: 1 }), /قیمت/);
    await assert.rejects(create({ walletFirstInstallment: true }), /دیجی/);
    const tier = campaign.tiers[0];
    const quote = await digi.quote(120000, 10000, 10000, [{ productId: product.id, baseToman: 120000 }]);
    assert.equal(quote.eligible, true);
    assert.equal(quote.totalToman, 125500);
    const order = await create({ expectedPayableToman: quote.totalToman,
      items: [{ ...body.items[0], campaignId: campaign.id, campaignTierId: tier.id }] });
    assert.equal((await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } })).campaignTierId, tier.id);
    assert.equal(order.gatewayFeeToman, 5500n); assert.equal(order.paymentMethod, 'digipay');
    await assert.rejects(digi.start(order.id, randomUUID()), /یافت/);
    const starts = await Promise.all([digi.start(order.id, user.id), digi.start(order.id, user.id)]);
    assert.equal(starts[0].paymentPageUrl, starts[1].paymentPageUrl);
    assert.equal(calls.filter(c => c.path.startsWith('tickets/')).length, 1);
    const purchase = await db.digipayTransaction.findUniqueOrThrow({ where: { orderId: order.id } });
    const remote = purchases.get(purchase.id);
    assert.equal(remote.amount, 1255000); assert(remote.basketDetailsDto.basketId.length <= 30);
    assert.equal(remote.cellNumber, user.phone); assert.equal(remote.basketDetailsDto.items[0].brand, publisher.nameFa);
    const callback = { purchaseId: purchase.id, state: purchase.callbackNonce, providerId: purchase.id, trackingCode: remote.trackingCode, amount: remote.amount, type: 13, result: 'SUCCESS' };
    await assert.rejects(digi.callback({ ...callback, state: 'b'.repeat(64) }), /معتبر/);
    await assert.rejects(digi.callback({ ...callback, amount: 1 }), /مبلغ/);
    await digi.callback({ purchaseId: purchase.id, state: purchase.callbackNonce });
    await digi.callback({ ...callback, result: 'FAILURE' });
    assert.equal(calls.filter(c => c.path.startsWith('purchases/verify')).length, 0, 'empty/failed callbacks never confirm a payment');
    failVerify = true; await digi.callback(callback);
    assert.equal((await db.digipayTransaction.findUniqueOrThrow({ where: { id: purchase.id } })).status, 'verifying', 'callback is persisted before retry');
    assert.equal(await db.payment.count({ where: { orderId: order.id } }), 0);
    failVerify = false; wrongAmount = true;
    await assert.rejects(digi.reconcile(order.id), /مبلغ/); wrongAmount = false; wrongIdentity = true;
    await assert.rejects(digi.reconcile(order.id), /شناسه/); wrongIdentity = false;
    await Promise.all([digi.callback(callback), digi.callback(callback), digi.reconcile(order.id)]);
    assert.equal(await db.payment.count({ where: { orderId: order.id } }), 1); assert.equal(grants.length, 1);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'paid');
    assert(calls.some(c => c.path === 'purchases/verify?type=13'));
    await assert.rejects(orders.uploadReceipt(order.id, { receiptImageUrl: '/test.png' }, actor), /درگاه/);
    await assert.rejects(orders.update(order.id, { shippingFeeToman: 1 }, actor), /درگاه/);
    await digi.reportDelivery(order.id);
    assert.equal(calls.filter(c => c.path.startsWith('purchases/deliver')).length, 0, 'delivery is not reported at payment time');
    await orders.updateStatus(order.id, { orderStatus: 'delivered' }, actor);
    await Promise.all([digi.reportDelivery(order.id), digi.reportDelivery(order.id)]);
    assert.equal(calls.filter(c => c.path === 'purchases/deliver?type=13').length, 1);
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const payments = new PaymentsService(db, audit, notifications, cashback, inventory, {}, digi);
    const requested = await payments.refund(payment.id, actor); assert.equal(requested.status, 'refund_pending');
    const refund = await db.digipayRefund.findFirstOrThrow({ where: { purchaseId: purchase.id } });
    await Promise.all([payments.refund(payment.id, actor), payments.refund(payment.id, actor)]);
    assert.equal(calls.filter(c => c.path === 'refunds?type=13').length, 1);
    await digi.reconcileRefund(refund.id);
    assert.equal((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status, 'refund_pending', 'pending inquiry is not refunded');
    await assert.rejects(orders.updateStatus(order.id, { orderStatus: 'shipped' }, actor), /خودکار/);
    refunds.get(refund.id).status = 0; failLocalRefund = true;
    await assert.rejects(digi.reconcileRefund(refund.id), /DB failure/);
    assert.equal((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status, 'refund_pending');
    failLocalRefund = false;
    await Promise.all([digi.reconcileRefund(refund.id), digi.reconcileRefund(refund.id)]);
    assert.equal((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status, 'refunded'); assert.equal(reversed.length, 1);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).orderStatus, 'refunded');

    // Wallet uses 11 from the callback; CREDIT uses 5. Neither is type=13.
    for (const type of [11, 5, 24]) {
      const other = await create(); await digi.start(other.id, user.id);
      const p = await db.digipayTransaction.findUniqueOrThrow({ where: { orderId: other.id } }), r = purchases.get(p.id);
      await digi.callback({ purchaseId: p.id, state: p.callbackNonce, providerId: p.id, amount: r.amount, trackingCode: r.trackingCode, type, result: 'SUCCESS' });
      assert(calls.some(c => c.path === `purchases/verify?type=${type}`));
      const payment = await db.payment.findFirstOrThrow({ where: { orderId: other.id } });
      if (type === 24) { await assert.rejects(digi.requestRefund(payment.id, actor), /پشتیبانی/); continue; }
      loseRefund = type === 5;
      await digi.requestRefund(payment.id, actor);
      const f = await db.digipayRefund.findFirstOrThrow({ where: { purchaseId: p.id } });
      assert.equal(f.refundType, type);
      refunds.get(f.id).status = type === 11 ? 1 : 0; refunds.get(f.id).resultCode = 6313;
      await digi.reconcileRefund(f.id);
      assert.equal((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status, type === 11 ? 'succeeded' : 'refunded');
      loseRefund = false;
      if (type === 11) {
        await digi.requestRefund(payment.id, actor);
        const retry = await db.digipayRefund.findFirstOrThrow({ where: { purchaseId: p.id }, orderBy: { createdAt: 'desc' } });
        assert.notEqual(retry.id, f.id, 'failed final refund gets a new identifier');
        refunds.get(retry.id).status = 0; await digi.reconcileRefund(retry.id);
        assert.equal((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status, 'refunded');
      }
    }
    const conflictOrder = await create(); await digi.start(conflictOrder.id, user.id);
    const cp = await db.digipayTransaction.findUniqueOrThrow({ where: { orderId: conflictOrder.id } }), cr = purchases.get(cp.id);
    await digi.callback({ purchaseId: cp.id, state: cp.callbackNonce, providerId: cp.id, trackingCode: cr.trackingCode, amount: cr.amount, type: 13 });
    const cpay = await db.payment.findFirstOrThrow({ where: { orderId: conflictOrder.id } });
    refundConflict = true; await digi.requestRefund(cpay.id, actor); refundConflict = false;
    const conflictRefund = await db.digipayRefund.findFirstOrThrow({ where: { purchaseId: cp.id } });
    await digi.reconcileRefund(conflictRefund.id);
    assert.equal((await db.digipayRefund.findUniqueOrThrow({ where: { id: conflictRefund.id } })).status, 'manual_review');
    assert.equal((await db.payment.findUniqueOrThrow({ where: { id: cpay.id } })).status, 'refund_pending', '6024 inquiry cannot falsely confirm the requested full amount');
    const expired = await create(); await digi.start(expired.id, user.id);
    const exp = await db.digipayTransaction.findUniqueOrThrow({ where: { orderId: expired.id } }), rem = purchases.get(exp.id); rem.terminalError = true;
    await digi.callback({ purchaseId: exp.id, state: exp.callbackNonce, providerId: exp.id, trackingCode: rem.trackingCode, amount: rem.amount, type: 13 });
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: expired.id } })).orderStatus, 'cancelled');
    loseTicket = true;
    const unknown = await create(); assert.match((await digi.start(unknown.id, user.id)).error, /قطعی/);
    await assert.rejects(digi.start(unknown.id, user.id), /تکراری/);
    console.log('PASS local DB: authoritative price, ticket/nonce/payload, empty GET and failure callbacks, dynamic types, real locks, tamper rejection, verify retry, exactly-once payment/cashback, delivery after fulfilment, pending/lost/failed/successful refunds, rollback recovery and expiry.');
  } finally {
    for (const id of ids) {
      await db.digipayRefund.deleteMany({ where: { purchase: { orderId: id } } });
      await db.digipayTransaction.deleteMany({ where: { orderId: id } });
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
