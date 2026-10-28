// Offline regressions against the real schemas, services, permissions and renderer.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
for (const ext of ['.ts', '.tsx']) {
  require.extensions[ext] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename, compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        experimentalDecorators: true, emitDecoratorMetadata: true,
        esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX,
      },
    });
    module._compile(outputText, filename);
  };
}
require('reflect-metadata');
const { ShippingService } = require('../apps/backend/src/shipping/shipping.service.ts');
const { OrdersService } = require('../apps/backend/src/orders/orders.service.ts');
const { ShippingController } = require('../apps/backend/src/shipping/shipping.controller.ts');
const { PermissionsGuard } = require('../apps/backend/src/common/guards/permissions.guard.ts');
const { Reflector } = require('@nestjs/core');
const { createShipmentBodySchema, updateShipmentBodySchema } = require('@onito/shared-types');
const { shipmentTrackingUrl, normalizeTrackingNumber } = require('@onito/shared-types/shipping');
const { mapBackendOrder } = require('../src/lib/order-mapper.ts');
const { OrderShipments } = require('../src/components/OrderShipments.tsx');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const admin = { id: 'admin', roles: ['admin'], permissions: [] };
const publisher = { id: 'publisher-user', roles: ['publisher'], permissions: ['orders.update'], publisherId: 'publisher' };
const foreign = { ...publisher, publisherId: 'other-publisher' };
const customer = { id: 'customer-user', roles: ['customer'], permissions: [] };
const uuid = 'd07903dc-0592-42f3-88ad-d4f7e22b1eb3';

function fixture({ status = 'processing' } = {}) {
  const order = {
    id: uuid, orderStatus: status, payments: [], customerId: 'customer', recipientName: 'مشتری',
    items: [{ product: { publisherId: publisher.publisherId } }],
  };
  const shipments = [{
    id: 'parcel-1', orderId: uuid, methodId: 'method', status: 'shipped',
    carrier: null, trackingUrl: null, trackingNumber: '000123',
    shippedAt: new Date('2026-10-20T10:00:00Z'), deliveredAt: null,
    method: { nameFa: 'پست پیشتاز', carrier: 'پست' },
  }];
  const notifications = [], audits = [], orderWrites = [], events = [], queries = [];
  let shipmentWrites = 0;
  const db = {
    order: {
      findUnique: async () => order,
      update: async ({ data }) => { orderWrites.push(data); Object.assign(order, data); return order; },
      findMany: async (query) => { queries.push(query); return [{ ...order, shipments }]; },
      count: async () => 1,
    },
    customer: { findUnique: async () => ({ id: 'customer' }) },
    shipment: {
      findUnique: async ({ where }) => {
        const row = shipments.find((s) => s.id === where.id);
        return row ? { ...row, order } : null;
      },
      findMany: async (query) => { queries.push(query); return shipments; },
      count: async ({ where }) => shipments.filter((s) => s.orderId === where.orderId && s.status !== where.status.not).length,
      update: async ({ where, data }) => {
        shipmentWrites++;
        const row = shipments.find((s) => s.id === where.id);
        Object.assign(row, data); return { ...row };
      },
      create: async ({ data }) => {
        shipmentWrites++;
        const row = { id: 'parcel-' + (shipments.length + 1), ...data };
        shipments.push(row); return row;
      },
    },
    orderEvent: { create: async ({ data }) => { events.push(data); return data; } },
    $transaction: async (run) => run(db),
  };
  const service = new ShippingService(db, { write: async (data) => audits.push(data) },
    { notifyForOrder: async (...args) => notifications.push(args) });
  return { service, db, order, shipments, notifications, audits, orderWrites, events, queries, writes: () => shipmentWrites };
}

async function main() {
  const code = '۰۰۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩';
  assert.equal(normalizeTrackingNumber('  ' + code + '  '), '0001234567890123456789');
  const body = createShipmentBodySchema.parse({ orderId: uuid, carrier: 'chapar', trackingNumber: code });
  assert.equal(body.trackingNumber, '0001234567890123456789');
  assert.equal(updateShipmentBodySchema.parse({ trackingNumber: '۰۰۰۹' }).trackingNumber, '0009');
  for (const trackingNumber of ['', '   ', 'x'.repeat(101)]) {
    assert.equal(createShipmentBodySchema.safeParse({ orderId: uuid, carrier: 'post', trackingNumber }).success, false);
  }
  for (const trackingUrl of ['javascript:alert(1)', 'data:text/html,unsafe', 'http://example.com', 'https://user:secret@example.com']) {
    assert.equal(updateShipmentBodySchema.safeParse({ trackingUrl }).success, false);
    assert.equal(shipmentTrackingUrl('other', trackingUrl), undefined);
  }
  assert.equal(shipmentTrackingUrl('پست پیشتاز'), 'https://tracking.post.ir/');
  assert.equal(shipmentTrackingUrl('چاپار'), 'https://www.chaparnet.com/track');
  assert.equal(shipmentTrackingUrl('تیپاکس'), 'https://tipaxco.com/tracking');
  assert.equal(shipmentTrackingUrl('ماهکس', 'https://example.com/track'), 'https://example.com/track');
  assert.equal(shipmentTrackingUrl('constructor'), undefined);

  const guard = new PermissionsGuard(new Reflector());
  for (const handler of ['createShipment', 'updateShipment']) {
    const context = (user) => ({
      getHandler: () => ShippingController.prototype[handler],
      getClass: () => ShippingController,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    });
    assert.equal(guard.canActivate(context(publisher)), true, 'existing publisher orders.update grants tracking access');
    assert.equal(guard.canActivate(context(admin)), true);
    assert.throws(() => guard.canActivate(context(customer)), /دسترسی غیرمجاز/);
  }

  for (const actor of [foreign, { ...publisher, publisherId: undefined }]) {
    const f = fixture();
    await assert.rejects(f.service.updateShipment('parcel-1', { trackingNumber: 'foreign-code' }, actor), /دسترسی غیرمجاز/);
    await assert.rejects(f.service.createShipment(body, actor), /دسترسی غیرمجاز/);
    assert.equal(f.writes(), 0, 'foreign publishers cannot mutate a shipment or create one');
    await assert.rejects(f.service.getShipment('parcel-1', actor), /دسترسی غیرمجاز/);
  }

  for (const orderStatus of ['cancelled', 'refunded']) {
    const f = fixture({ status: orderStatus });
    await assert.rejects(f.service.createShipment(body, admin), /لغو|مسترد/);
    await assert.rejects(f.service.updateShipment('parcel-1', { trackingNumber: 'closed' }, admin), /لغو|مسترد/);
    assert.equal(f.writes(), 0);
  }

  const f = fixture();
  const shippedAt = f.shipments[0].shippedAt;
  await f.service.updateShipment('parcel-1', { trackingNumber: '000999', carrier: 'chapar', status: 'shipped' }, publisher);
  assert.equal(f.shipments[0].trackingNumber, '000999');
  assert.equal(f.shipments[0].carrier, 'chapar');
  assert.equal(f.shipments[0].shippedAt, shippedAt);
  assert.equal(f.orderWrites.length, 0, 'correcting tracking does not change order status');
  assert.equal(f.events.length, 0, 'no duplicate shipping event');
  assert.equal(f.notifications.length, 1, 'a late tracking code notifies the customer');
  assert.equal(f.audits[0].newValue.carrier, 'chapar');
  await assert.rejects(f.service.updateShipment('parcel-1', { status: 'shipped' }, admin), /تغییر نکرده/);

  const legacy = fixture();
  legacy.shipments.length = 0;
  const created = await legacy.service.createShipment(body, publisher);
  assert.equal(created.status, 'pending');
  assert.equal(created.carrier, 'chapar');
  assert.equal(legacy.orderWrites.length, 0, 'registering a legacy parcel does not mark an order shipped');
  assert.equal(legacy.notifications.length, 1);
  assert.equal(legacy.audits[0].action, 'CREATE_SHIPMENT');

  const multi = fixture();
  multi.shipments.push({ id: 'parcel-2', orderId: uuid, status: 'shipped' });
  await multi.service.updateShipment('parcel-1', { status: 'delivered' }, publisher);
  assert.equal(multi.order.orderStatus, 'processing', 'one delivered parcel cannot complete the whole order');
  assert.equal(multi.orderWrites.length, 0);
  await multi.service.updateShipment('parcel-2', { status: 'delivered' }, admin);
  assert.equal(multi.order.orderStatus, 'delivered');

  await f.service.listShipments({}, publisher);
  assert.equal(f.queries.at(-1).where.order.items.some.product.publisherId, publisher.publisherId);
  await assert.rejects(f.service.listShipments({}, { ...publisher, publisherId: undefined }), /ناشر/);
  await assert.rejects(f.service.updateShipment('missing', { trackingNumber: 'x' }, admin), /یافت نشد/);

  const orderService = new OrdersService(f.db, {}, {}, {}, {}, {}, {}, {});
  await orderService.myOrders({}, customer);
  assert.ok(f.queries.at(-1).select.shipments.include.method, 'customer list includes shipping method metadata');
  f.order.customerId = 'another-customer';
  await assert.rejects(orderService.get(uuid, customer), /دسترسی غیرمجاز/);

  const mapped = mapBackendOrder({
    id: uuid, createdAt: '2026-10-29T10:00:00Z',
    shipments: [
      { ...f.shipments[0], trackingNumber: '000999' },
      { id: 'other', carrier: 'ماهکس', trackingNumber: 'ABC-001', trackingUrl: 'javascript:alert(1)' },
    ],
    payments: [{ trackingCode: 'bank-reference', method: 'card_to_card' }],
  });
  assert.equal(mapped.shipments.length, 2);
  assert.equal(mapped.shipments[0].trackingNumber, '000999');
  assert.equal(mapped.cardToCardDetails.trackingNumber, 'bank-reference', 'bank tracking stays separate');
  const html = renderToStaticMarkup(React.createElement(OrderShipments, { shipments: mapped.shipments }));
  assert.ok(html.includes('000999') && html.includes('ABC-001'));
  assert.ok(html.includes('https://www.chaparnet.com/track'));
  assert.ok(!html.includes('javascript:') && !html.includes('bank-reference'));
  const empty = renderToStaticMarkup(React.createElement(OrderShipments));
  assert.ok(empty.includes('هنوز کد رهگیری'));
  console.log('PASS: tracking validation, carrier links, permissions, publisher isolation, legacy creation, status corrections, multi-parcel delivery, customer mapping and rendering.');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
