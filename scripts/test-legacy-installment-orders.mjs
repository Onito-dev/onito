import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { installmentShell, legacyInstallmentGroups, importedOrderStatus } from './lib/woocommerce-orders.mjs';

assert.deepEqual(installmentShell({ order_item_name: 'Installment #2 for Order #584' }), { number: 2, parentId: 584 });
assert.equal(installmentShell({ order_item_name: 'Game with installment option' }), null);
assert.deepEqual(importedOrderStatus('wc-custom-plugin'), ['pending', 'in_review']);
assert.deepEqual(importedOrderStatus('wc-cancelled'), ['rejected', 'cancelled']);
assert.deepEqual(importedOrderStatus('wc-refunded'), ['refunded', 'refunded']);
const sourceOrders = [
  { id: 584, customer_id: 1, total_amount: 156667 },
  { id: 590, customer_id: 1, total_amount: 156667 },
  { id: 592, customer_id: 1, total_amount: 156667 },
];
const sourceItems = new Map([
  [584, [{ order_item_name: 'Game', line_subtotal: 470000 }]],
  [590, [{ order_item_name: 'Installment #2 for Order #584' }]],
  [592, [{ order_item_name: 'Installment #3 for Order #584' }]],
]);
assert.equal(legacyInstallmentGroups(sourceOrders, sourceItems).get(584).invoice, 470000);
assert.equal(legacyInstallmentGroups(sourceOrders.slice(0, 2), sourceItems).size, 0, 'incomplete schedules are not guessed');
assert.equal(legacyInstallmentGroups(sourceOrders.map(row => ({ ...row, customer_id: row.id === 592 ? 2 : 1 })), sourceItems).size, 0);

// A dedicated schema on the existing LOCAL development server. No env/remote DB.
const client = new pg.Client({ host: '127.0.0.1', port: 55432, user: 'postgres', password: 'postgres', database: 'onito', connectionTimeoutMillis: 5000 });
const schema = `legacy_installment_test_${randomUUID().replaceAll('-', '')}`;
const migration = readFileSync(new URL('../apps/backend/prisma/migrations/20261029180000_legacy_installment_orders/migration.sql', import.meta.url), 'utf8');
try {
  await client.connect();
  await client.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}, public`);
  await client.query(`
    CREATE TABLE customers (id uuid PRIMARY KEY, total_orders int DEFAULT 0, total_spent_toman bigint DEFAULT 0, outstanding_toman bigint DEFAULT 0, first_order_at timestamptz, last_order_at timestamptz, updated_at timestamptz);
    CREATE TABLE products (id uuid PRIMARY KEY, slug text, status text, payload jsonb, updated_at timestamptz);
    CREATE TABLE orders (id uuid PRIMARY KEY, wp_order_id bigint, customer_id uuid, final_payable_toman bigint, total_items_toman bigint,
      discount_toman bigint DEFAULT 0, shipping_fee_toman bigint DEFAULT 0, order_status text, payment_status text, created_at timestamptz DEFAULT now(), updated_at timestamptz);
    CREATE TABLE order_items (id uuid PRIMARY KEY, order_id uuid, product_id uuid, title_fa text, line_total_toman bigint, installment_plan_id uuid);
    CREATE TABLE payment_plans (id uuid PRIMARY KEY, slug text UNIQUE, name_fa text, installment_count int, interest_rate_percent int, is_active boolean);
    CREATE TABLE payments (id uuid PRIMARY KEY, order_id uuid, amount_toman bigint, status text, reviewed_at timestamptz, created_at timestamptz DEFAULT now());
    CREATE TABLE payment_installments (id uuid PRIMARY KEY, payment_plan_id uuid, order_id uuid, order_item_id uuid, installment_number int, amount_toman bigint,
      due_at timestamptz, due_label_fa text, status text, paid_at timestamptz, payment_id uuid);
    CREATE TABLE shipments (order_id uuid);
    CREATE TABLE settlement_items (order_id uuid);
    CREATE TABLE wallet_transactions (related_order_id uuid);
    CREATE TABLE audit_logs (entity_kind text, entity_id uuid, action text, new_value jsonb);
    CREATE TABLE order_events (id uuid, order_id uuid, from_status text, to_status text, note text);
  `);
  const customer = randomUUID(), differentCustomer = randomUUID(), importedProduct = randomUUID(), manualArchive = randomUUID();
  await client.query('INSERT INTO customers (id) VALUES ($1),($2)', [customer, differentCustomer]);
  for (const [id, wp] of [[importedProduct, 1], [manualArchive, 2]]) {
    await client.query("INSERT INTO products (id,slug,status,payload) VALUES ($1,$2,'archived',$3)", [id, `wp-${wp}`, { imported: true, orderItemName: 'Game' }]);
  }
  await client.query("INSERT INTO audit_logs VALUES ('Product',$1,'DELETE_PRODUCT','{\"status\":\"archived\"}')", [manualArchive]);
  async function purchase(wp, deposit, invoice = 470000, orderStatus = 'processing') {
    const id = randomUUID(), itemId = randomUUID();
    await client.query('INSERT INTO orders (id,wp_order_id,customer_id,final_payable_toman,total_items_toman,order_status,payment_status) VALUES ($1,$2,$3,$4,$5,$6,\'pending\')', [id, wp, customer, deposit, invoice, orderStatus]);
    await client.query("INSERT INTO order_items (id,order_id,product_id,title_fa,line_total_toman) VALUES ($1,$2,$3,'Game',$4)", [itemId, id, importedProduct, invoice]);
    const paymentId = randomUUID();
    await client.query("INSERT INTO payments (id,order_id,amount_toman,status) VALUES ($1,$2,$3,'succeeded')", [paymentId, id, deposit]);
    return { id, wp, itemId, paymentId };
  }
  async function shell(parent, wp, stage, amount, { paid = false, owner = customer } = {}) {
    const id = randomUUID(), productId = randomUUID(), title = `Installment #${stage} for Order #${parent.wp}`;
    await client.query("INSERT INTO products (id,slug,status,payload) VALUES ($1,$2,'archived',$3)", [productId, `wp-${wp}`, { imported: true, orderItemName: title }]);
    await client.query("INSERT INTO orders (id,wp_order_id,customer_id,final_payable_toman,total_items_toman,order_status,payment_status) VALUES ($1,$2,$3,$4,$4,'pending_payment',$5)", [id, wp, owner, amount, paid ? 'paid' : 'pending']);
    await client.query('INSERT INTO order_items (id,order_id,product_id,title_fa,line_total_toman) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), id, productId, title, amount]);
    if (paid) await client.query("INSERT INTO payments (id,order_id,amount_toman,status) VALUES ($1,$2,$3,'succeeded')", [randomUUID(), id, amount]);
    return id;
  }
  const first = await purchase(100, 235000);
  const child = await shell(first, 101, 2, 235000);
  const thirds = await purchase(200, 156667);
  await shell(thirds, 201, 2, 156667, { paid: true });
  await shell(thirds, 202, 3, 156667);
  const cancelled = await purchase(300, 235000, 470000, 'cancelled');
  const cancelledChild = await shell(cancelled, 301, 2, 235000);
  const incomplete = await purchase(400, 156667);
  const incompleteChild = await shell(incomplete, 401, 3, 156667);
  const wrongOwner = await purchase(500, 235000);
  const wrongOwnerChild = await shell(wrongOwner, 501, 2, 235000, { owner: differentCustomer });
  const edited = await purchase(600, 235000);
  const editedChild = await shell(edited, 601, 2, 235000);
  await client.query("INSERT INTO audit_logs VALUES ('Order',$1,'UPDATE_ORDER','{}')", [edited.id]);
  const moneyBefore = (await client.query('SELECT sum(amount_toman)::text AS total FROM payments')).rows[0].total;
  const countBefore = Number((await client.query('SELECT count(*) FROM orders')).rows[0].count);
  await client.query(migration);
  assert.equal(Number((await client.query('SELECT count(*) FROM orders')).rows[0].count), countBefore, 'source orders are retained');
  assert.equal(Number((await client.query('SELECT count(*) FROM orders WHERE parent_order_id IS NOT NULL')).rows[0].count), 3);
  const root = (await client.query('SELECT final_payable_toman,payment_status FROM orders WHERE id=$1', [first.id])).rows[0];
  assert.deepEqual(root, { final_payable_toman: '470000', payment_status: 'partially_paid' });
  assert.equal((await client.query('SELECT parent_order_id FROM orders WHERE id=$1', [child])).rows[0].parent_order_id, first.id);
  assert.equal(Number((await client.query('SELECT count(*) FROM payment_installments')).rows[0].count), 5);
  assert.equal((await client.query('SELECT sum(amount_toman)::text AS total FROM payments')).rows[0].total, moneyBefore, 'no payments are invented/deleted');
  assert.equal((await client.query('SELECT status FROM products WHERE id=$1', [importedProduct])).rows[0].status, 'draft');
  assert.equal((await client.query('SELECT status FROM products WHERE id=$1', [manualArchive])).rows[0].status, 'archived', 'manual archives are respected');
  for (const id of [cancelledChild, incompleteChild, wrongOwnerChild, editedChild]) {
    assert.equal((await client.query('SELECT parent_order_id FROM orders WHERE id=$1', [id])).rows[0].parent_order_id, null, 'ambiguous histories stay untouched');
  }
  assert.equal((await client.query('SELECT order_status FROM orders WHERE id=$1', [cancelled.id])).rows[0].order_status, 'cancelled');
  await client.query(migration);
  assert.equal(Number((await client.query('SELECT count(*) FROM payment_installments')).rows[0].count), 5, 'migration retry is idempotent');
  console.log('Legacy installment migration passed: source records retained, purchases counted once, original payments preserved, rounding, cancelled/edited histories, explicit archives and retries.');
} finally {
  await client.query('ROLLBACK').catch(() => {});
  if (!/^legacy_installment_test_[a-f0-9]{32}$/.test(schema)) throw new Error('Invalid test schema');
  await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
  await client.end();
}
