// Real Prisma/services and an isolated schema on the LOCAL development database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const ts = require('typescript');
const { Client } = require('pg');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
    },
  }).outputText, filename);
};
require('reflect-metadata');
const { PrismaClient } = require('@prisma/client');
const { ReportsService } = require('../apps/backend/src/reports/reports.service.ts');
const schema = `woo_fee_test_${crypto.randomUUID().replaceAll('-', '')}`;
const url = `postgresql://postgres:postgres@127.0.0.1:55432/onito?schema=${schema}`;
const sql = new Client({ host: '127.0.0.1', port: 55432, user: 'postgres', password: 'postgres', database: 'onito', connectionTimeoutMillis: 5000 });
const db = new PrismaClient({ datasourceUrl: url });
const migration = fs.readFileSync('apps/backend/prisma/migrations/20261030001500_woocommerce_fee_lines/migration.sql', 'utf8');

async function main() {
  await sql.connect();
  await sql.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}, public`);
  for (const table of ['users', 'customers', 'publishers', 'products', 'orders', 'order_items', 'payment_plans', 'payment_installments', 'payments', 'customer_addresses', 'ordered_item_addons']) {
    await sql.query(`CREATE TABLE ${schema}.${table} (LIKE public.${table} INCLUDING ALL)`);
  }
  await sql.query(migration); // Adds the classification columns to this empty fixture.
  const publisher = await db.publisher.create({ data: { slug: 'fixture', nameFa: 'Fixture publisher' } });
  const customer = await db.customer.create({ data: { user: { create: { phone: '09100000000', displayName: 'Fixture buyer' } } } });
  const product = await db.product.create({ data: { slug: 'fixture-root', titleFa: 'ROOT', publisherId: publisher.id, priceToman: 15680000n, status: 'active' } });
  const admin = { id: customer.userId, roles: ['admin'], permissions: [] };
  const reports = new ReportsService(db, {});
  const sourceFees = [
    ['نقشه های اضافه بازی (مپ لجند)', 400000n],
    ['نقشه های اضافه بازی (مپ شهر)', 400000n],
    ['نقشه های اضافه بازی (مپ قلعه)', 400000n],
    ['کارمزد اقساط افزونه‌ها', 144000n],
  ];
  const order = await db.order.create({ data: {
    orderNumber: 'WP-4794', wpOrderId: 4794n, customerId: customer.id,
    totalItemsToman: 17024000n, finalPayableToman: 17174000n, shippingFeeToman: 150000n,
    orderStatus: 'processing', paymentStatus: 'partially_paid',
    items: { create: [
      { productId: product.id, titleFa: 'ROOT', quantity: 1, unitPriceToman: 14480000n, lineTotalToman: 15680000n,
        hasAddons: true, addonsTotalToman: 1200000n,
        addonLines: { create: sourceFees.slice(0, 3).map(([titleFa, priceToman]) => ({ titleFa, priceToman, quantity: 1 })) } },
      ...sourceFees.map(([titleFa, price]) => ({ productId: product.id, titleFa, quantity: 1, unitPriceToman: price, lineTotalToman: price })),
    ] },
  }, include: { items: true } });
  const mainItem = order.items.find(item => item.titleFa === 'ROOT');
  const plan = await db.paymentPlan.create({ data: { slug: 'fixture-plan', nameFa: '3 stages', installmentCount: 3 } });
  const payment = await db.payment.create({ data: { orderId: order.id, customerId: customer.id, amountToman: 5000000n, method: 'card_to_card', status: 'succeeded', referenceId: 'original-receipt' } });
  await db.orderItem.update({ where: { id: mainItem.id }, data: { installmentPlanId: plan.id } });
  await db.paymentInstallment.createMany({ data: [5000000n, 6087000n, 6087000n].map((amount, index) => ({
    // Old reconciliation could attach a stage to the first fee row it found.
    orderId: order.id, orderItemId: index === 1 ? order.items.find(item => item.titleFa === sourceFees[0][0]).id : mainItem.id,
    paymentPlanId: plan.id, installmentNumber: index + 1,
    amountToman: amount, status: index === 0 ? 'paid' : 'pending', paymentId: index === 0 ? payment.id : null,
  })) });
  // A real product with a fee-like name and quantity two must remain a purchase.
  await db.order.create({ data: {
    orderNumber: 'NATIVE-1', customerId: customer.id, totalItemsToman: 800000n,
    finalPayableToman: 800000n, orderStatus: 'completed', paymentStatus: 'paid',
    items: { create: { productId: product.id, titleFa: sourceFees[0][0], quantity: 2, unitPriceToman: 400000n, lineTotalToman: 800000n } },
  } });
  const financialSnapshot = async () => JSON.stringify({
    order: await db.order.findUnique({ where: { id: order.id } }),
    payments: await db.payment.findMany({ orderBy: { id: 'asc' } }),
    stages: await db.paymentInstallment.findMany({ orderBy: { installmentNumber: 'asc' } }),
  }, (_, value) => typeof value === 'bigint' ? value.toString() : value);
  const moneyBefore = await financialSnapshot();
  const before = await reports.productSales(admin, { productId: product.id });
  assert.equal(before.rows[0].totalQuantity, 7, 'reproduces fee rows counted as game copies');
  await sql.query(migration);
  const after = await reports.productSales(admin, { productId: product.id });
  const row = after.rows[0];
  assert.equal(row.totalQuantity, 3, 'one imported game plus two genuine native units');
  assert.equal(row.ordersCount, 2);
  assert.equal(row.customerOrders.length, 2, 'one buyer row per order/product');
  assert.equal(row.salesToman, 17824000);
  assert.equal(row.salesToman, before.rows[0].salesToman, 'fee amounts are preserved in sales');
  assert.equal(row.customerOrders.find(item => item.orderNumber === 'WP-4794').quantity, 1);
  assert.equal(row.customerOrders.find(item => item.orderNumber === 'WP-4794').lineTotalToman, 17024000);
  assert.equal(row.addonsQuantity, 3, 'fees do not duplicate purchased addons');
  const publisherView = await reports.productSales({ ...admin, roles: ['publisher'], publisherId: publisher.id }, { productId: product.id });
  assert.equal(publisherView.rows[0].totalQuantity, 3);
  assert.equal(publisherView.rows[0].customerOrders.length, 2);
  assert.equal((await reports.productSales({ ...admin, roles: ['publisher'], publisherId: crypto.randomUUID() }, { productId: product.id })).rows.length, 0);
  assert.equal(await financialSnapshot(), moneyBefore, 'no invoice, receipt or installment is rewritten');
  const ledger = await reports.productInstallments(admin, { productId: product.id });
  assert.equal(ledger.rows.length, 2, 'fee rows do not become installment buyers');
  assert.equal(ledger.rows.find(item => item.orderNumber === 'WP-4794').stages.length, 3);
  assert.equal(ledger.rows.find(item => item.orderNumber === 'WP-4794').grossToman, 17024000);
  await sql.query(migration);
  assert.equal(await financialSnapshot(), moneyBefore);
  assert.equal(await db.orderItem.count({ where: { lineKind: 'fee' } }), 4, 'retry does not reclassify native products');
  console.log('WooCommerce fee report passed: source-verified classification, one buyer row, correct quantities, unchanged money, native multi-unit orders and installment ledger.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await db.$disconnect();
  await sql.query('ROLLBACK').catch(() => {});
  if (!/^woo_fee_test_[a-f0-9]{32}$/.test(schema)) throw new Error('Invalid test schema');
  await sql.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
  await sql.end();
});
