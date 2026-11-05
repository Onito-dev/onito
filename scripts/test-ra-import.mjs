/** Financial migration integration test, in a disposable LOCAL database only. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import pg from 'pg';
import { readSource, applyPaymentConfirmations } from './inspect-ra.mjs';
import { buildPayload, renderSql } from './build-ra-import.mjs';
import { buildAddressPayload, renderAddressSql, extractAddress } from './build-ra-address-repair.mjs';

const directory = path.resolve('.freebuff/ra-migration');
const json = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const discovery = json('target-discovery.json'), decisions = json('decisions.json');
const original = readSource('E:/Board Game/manage/boardgame_shop.db');
const payload = buildPayload(original, json('phones.json'), decisions, discovery);
const sql = renderSql(payload);
if (!process.env.DATABASE_URL) process.loadEnvFile('apps/backend/.env');
const url = new URL(process.env.DATABASE_URL);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '55432') throw new Error('Tests require local PostgreSQL on 55432');
const database = `ra_migration_test_${randomUUID().replaceAll('-', '')}`;
assert.match(database, /^ra_migration_test_[a-f0-9]{32}$/);
const admin = new pg.Client({ connectionString: url.href });
await admin.connect();
let client;
const key = value => createHash('md5').update(`onito:boardgame-manage:ra:v1:${value}`).digest('hex');
const uuidKey = value => { const h = key(value); return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`; };
try {
  await admin.query(`CREATE DATABASE ${database}`);
  url.pathname = `/${database}`;
  client = new pg.Client({ connectionString: url.href });
  await client.connect();
  await client.query(fs.readFileSync(path.join(directory, 'test-schema.sql'), 'utf8'));
  const customerRole = randomUUID();
  await client.query("INSERT INTO roles(id,slug,name_fa) VALUES ($1,'customer','Customer')", [customerRole]);
  const product = payload.product;
  await client.query("INSERT INTO publishers(id,slug,name_fa,updated_at) VALUES ($1,'bamboo','Bamboo',now())", [product.publisher_id]);
  await client.query("INSERT INTO products(id,publisher_id,slug,title_fa,title_en,status,updated_at) VALUES ($1,$2,'ra','Ra','Ra','active',now())", [product.id, product.publisher_id]);
  for (const [index, rows] of [...Map.groupBy(discovery.account_matches, row => row.source_customer_id).values()].entries()) {
    const row = rows.find(row => row.existing_user_id);
    if (!row) continue;
    const phone = [row.canonical_phone, `98${row.canonical_phone.slice(1)}`, `+98${row.canonical_phone.slice(1)}`, row.canonical_phone.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[+d])][index % 4];
    await client.query("INSERT INTO users(id,phone,display_name,full_name,updated_at) VALUES ($1,$2,'Existing','Existing',now())", [row.existing_user_id, phone]);
    await client.query('INSERT INTO customers(id,user_id,total_orders,total_spent_toman,outstanding_toman,updated_at) VALUES ($1,$2,7,5000,100,now())', [row.existing_customer_id ?? randomUUID(), row.existing_user_id]);
  }
  for (const phone of Object.values(decisions.requiredExistingCustomers)) {
    if (discovery.account_matches.some(row => row.canonical_phone === phone && row.existing_user_id)) continue;
    const id = randomUUID();
    await client.query("INSERT INTO users(id,phone,display_name,updated_at) VALUES ($1,$2,'Corrected existing',now())", [id, `+98${phone.slice(1)}`]);
    await client.query('INSERT INTO customers(id,user_id,updated_at) VALUES ($1,$2,now())', [randomUUID(), id]);
  }
  const existingAddon = randomUUID();
  await client.query('INSERT INTO product_addons(id,product_id,title_fa,price_toman,is_active,updated_at) VALUES ($1,$2,$3,999999,true,now())', [existingAddon, product.id, original.accessories[0].name]);
  const before = await client.query('SELECT count(*)::integer n FROM users');

  // Failure after creating some accounts must undo every write in the statement.
  const corrected36 = decisions.requiredExistingCustomers['36'];
  const existing36 = (await client.query('SELECT id FROM users WHERE phone=$1', [`+98${corrected36.slice(1)}`])).rows[0].id;
  await client.query('UPDATE users SET phone=$1 WHERE id=$2', ['09999999999', existing36]);
  await assert.rejects(client.query(sql), /Required existing account not found/);
  assert.equal((await client.query('SELECT count(*)::integer n FROM users')).rows[0].n, before.rows[0].n);
  assert.equal((await client.query('SELECT count(*)::integer n FROM orders')).rows[0].n, 0);
  await client.query('UPDATE users SET phone=$1 WHERE id=$2', [`+98${corrected36.slice(1)}`, existing36]);

  // Different national/international representations resolving to two accounts must abort.
  const ambiguous = randomUUID();
  await client.query("INSERT INTO users(id,phone,updated_at) VALUES ($1,'09127391163',now())", [ambiguous]);
  await assert.rejects(client.query(sql), /Multiple accounts match source customer/);
  assert.equal((await client.query('SELECT count(*)::integer n FROM orders')).rows[0].n, 0);
  await client.query('DELETE FROM users WHERE id=$1', [ambiguous]);

  // A late failure, after all orders/payments were inserted, must also undo everything.
  const invalidCounts = structuredClone(payload);
  invalidCounts.counts.orders++;
  await assert.rejects(client.query(renderSql(invalidCounts)), /Final import counts differ/);
  assert.equal((await client.query('SELECT count(*)::integer n FROM orders')).rows[0].n, 0);
  assert.equal((await client.query('SELECT count(*)::integer n FROM users')).rows[0].n, before.rows[0].n);

  const execution = await client.query(sql);
  const summary = JSON.parse(execution.at(-1).rows[0].ra_import_result);
  assert.equal(summary.new_accounts_on_first_run, 21);
  assert.equal(summary.distinct_accounts_used, 48);
  assert.equal(summary.orders_on_first_run, 50);
  assert.equal(summary.addons_on_first_run, 108);
  assert.equal(summary.installments_including_advances, 164);
  assert.equal(summary.historical_payment_records, 81);
  assert.equal(summary.paid_stages_with_unknown_payment_date, 28);
  assert.equal((await client.query('SELECT count(*)::integer n FROM users')).rows[0].n - before.rows[0].n, 21);
  assert.deepEqual((await client.query('SELECT price_toman::text,is_active FROM product_addons WHERE id=$1', [existingAddon])).rows[0], { price_toman: '999999', is_active: true });

  const effective = applyPaymentConfirmations(original, decisions);
  for (const sale of effective.sales) {
    const orderId = uuidKey(`sale:${sale.id}`);
    const order = (await client.query('SELECT * FROM orders WHERE id=$1', [orderId])).rows[0];
    const stages = effective.installments.filter(i => i.sale_id === sale.id);
    assert.equal(Number(order.final_payable_toman), sale.prepayment + stages.reduce((n,i)=>n+i.amount,0));
    if ([3,34].includes(sale.id)) assert.equal(order.payment_status, 'paid');
    if (sale.status === 'cancelled') assert.equal(order.order_status, 'cancelled');
    for (const stage of stages) {
      const imported = (await client.query('SELECT * FROM payment_installments WHERE id=$1', [uuidKey(`installment:${stage.id}`)])).rows[0];
      assert.equal(Number(imported.amount_toman), stage.amount);
      assert.equal(imported.installment_number, stage.installment_number + (sale.prepayment > 0 ? 1 : 0));
      assert.equal(imported.status, sale.status === 'cancelled' ? 'cancelled' : stage.status === 'unpaid' ? 'pending' : stage.status);
      if (stage.migration_confirmation) { assert.equal(imported.paid_at, null); assert.equal(imported.payment_id, null); }
      if (stage.paid_date) assert.equal(imported.paid_at.toISOString(), new Date(`${stage.paid_date.replace(' ','T')}+03:30`).toISOString());
      assert.equal(imported.due_at.toISOString(), new Date(`${stage.due_date}T00:00:00+03:30`).toISOString());
    }
  }
  const sameOwner = (await client.query('SELECT DISTINCT customer_id FROM orders WHERE id=ANY($1::uuid[])', [effective.sales.filter(s=>[15,47].includes(s.customer_id)).map(s=>uuidKey(`sale:${s.id}`))])).rows;
  assert.equal(sameOwner.length,1);
  const overpaid = (await client.query('SELECT amount_toman::text FROM payments WHERE id=$1',[uuidKey('payment:108')])).rows[0];
  assert.equal(overpaid.amount_toman,'2500000');
  for (const id of [3,34]) {
    const owner = (await client.query('SELECT customer_id FROM orders WHERE id=$1',[uuidKey(`sale:${id}`)])).rows[0].customer_id;
    const openStages = (await client.query("SELECT count(*)::integer n FROM payment_installments i JOIN orders o ON o.id=i.order_id WHERE o.customer_id=$1 AND i.status IN ('pending','overdue')",[owner])).rows[0].n;
    if (!openStages) {
      const oldCustomer = discovery.account_matches.find(row=>row.existing_customer_id===owner);
      assert.equal(Number((await client.query('SELECT outstanding_toman FROM customers WHERE id=$1',[owner])).rows[0].outstanding_toman),oldCustomer?100:0);
    }
  }
  for (const table of ['inventory_movements','wallet_transactions','notifications','shipments']) {
    const exists = (await client.query('SELECT to_regclass($1) AS name',[table])).rows[0].name;
    if (exists) assert.equal((await client.query(`SELECT count(*)::integer n FROM ${table}`)).rows[0].n,0);
  }
  const counts = async () => (await client.query(`SELECT (SELECT count(*) FROM users)::text users,
    (SELECT count(*) FROM orders)::text orders,(SELECT count(*) FROM payments)::text payments,
    (SELECT sum(total_orders) FROM customers)::text total_orders,
    (SELECT sum(outstanding_toman) FROM customers)::text outstanding,
    (SELECT count(*) FROM audit_logs)::text audits`)).rows[0];
  const first = await counts();
  await client.query(sql);
  assert.deepEqual(await counts(), first, 'retry must not duplicate rows or CRM totals');
  const changed = structuredClone(payload);changed.fingerprint = 'changed';
  await assert.rejects(client.query(renderSql(changed)), /different Ra import batch/);
  assert.deepEqual(await counts(), first);
  const addressPayload=buildAddressPayload(payload);
  const addressSql=renderAddressSql(addressPayload).replaceAll('address-repair:v2','address-repair:v1');
  assert.equal(addressPayload.counts.usableAddresses,46);
  assert.equal(addressPayload.counts.postalCodes,41);
  assert.equal(extractAddress('0'),null);
  assert.equal(extractAddress('تهران\nکد پستی: ۱۲۳۴۵۶۷۸۹۰').postalCode,'1234567890');
  assert.equal(extractAddress('تهران\nکد پستی: ۱۲۳۴۵۶۷۸۹۰').fullAddress,'تهران');
  assert.equal(addressPayload.people.find(p=>p.sourceId===42).address.postalCode,'14811638834');
  const owner2=(await client.query('SELECT id FROM customers WHERE user_id=$1',[payload.customers.find(p=>p.id===2).expectedUserId])).rows[0].id;
  const samePlace=randomUUID();
  await client.query(`INSERT INTO customer_addresses(id,customer_id,recipient_name,phone,province,city,full_address,is_default)
    VALUES($1,$2,'Existing recipient','09123456789','','',$3,true)`,[samePlace,owner2,original.customers.find(c=>c.id===2).address]);
  const owner3=(await client.query('SELECT customer_id FROM orders WHERE id=$1',[uuidKey('sale:34')])).rows[0].customer_id;
  const unrelated=randomUUID();
  await client.query(`INSERT INTO customer_addresses(id,customer_id,recipient_name,phone,province,city,full_address,is_default)
    VALUES($1,$2,'Current recipient','09123456780','تهران','تهران','نشانی جدید ثبت‌شده توسط مشتری',true)`,[unrelated,owner3]);
  await client.query('UPDATE orders SET address_id=$1 WHERE id=$2',[unrelated,uuidKey('sale:34')]);
  const brokenAddress=structuredClone(addressPayload);
  brokenAddress.contracts.at(-1).customerSourceId=2;
  await assert.rejects(client.query(renderAddressSql(brokenAddress)),/Order identity changed/);
  assert.equal((await client.query('SELECT count(*)::integer n FROM customer_addresses')).rows[0].n,2,'late repair failure must roll back newly created addresses');
  const addressDecisions={skipAddressSourceIds:[5,50],postalCodeOverrides:{'42':'1481638834'}};
  const correctedAddresses=buildAddressPayload(payload,addressDecisions);
  const correctedAddressSql=renderAddressSql(correctedAddresses);
  assert.equal(correctedAddresses.people.find(p=>p.sourceId===42).address.postalCode,'1481638834');
  await client.query('BEGIN');
  await client.query(correctedAddressSql);
  assert.equal((await client.query("SELECT count(*)::integer n FROM customer_addresses WHERE postal_code='1481638834'")).rows[0].n,1);
  await client.query('ROLLBACK');
  const addressesRun=await client.query(addressSql);
  const addressSummary=JSON.parse(addressesRun.at(-1).rows[0].ra_address_repair_result);
  assert.equal(addressSummary.addresses_created,45);
  assert.equal(addressSummary.existing_same_place_addresses_reused,1);
  assert.equal(addressSummary.orders_linked,47);
  assert.equal(addressSummary.existing_order_addresses_retained,1);
  assert.equal(addressSummary.orders_without_source_address.length,2);
  assert.equal((await client.query('SELECT address_id FROM orders WHERE id=$1',[uuidKey('sale:34')])).rows[0].address_id,unrelated);
  assert.equal((await client.query('SELECT postal_code FROM customer_addresses WHERE id=$1',[samePlace])).rows[0].postal_code,'6137794793');
  assert.equal((await client.query('SELECT is_default FROM customer_addresses WHERE id=$1',[unrelated])).rows[0].is_default,true);
  for(const person of addressPayload.people.filter(p=>p.address)) {
    if(person.sourceId===2)continue;
    const addresses=(await client.query('SELECT * FROM customer_addresses WHERE full_address=$1',[person.address.fullAddress])).rows;
    assert.ok(addresses.some(a=>a.postal_code===person.address.postalCode&&a.province===person.address.province&&a.city===person.address.city),`Address/postal fields match for source ${person.sourceId}`);
  }
  const addressCount=(await client.query('SELECT count(*)::integer n FROM customer_addresses')).rows[0].n;
  await client.query(addressSql);
  assert.equal((await client.query('SELECT count(*)::integer n FROM customer_addresses')).rows[0].n,addressCount,'address retry is idempotent');
  await client.query(correctedAddressSql);
  assert.equal((await client.query('SELECT count(*)::integer n FROM customer_addresses')).rows[0].n,addressCount,'postal correction reuses the old address');
  assert.equal((await client.query("SELECT count(*)::integer n FROM customer_addresses WHERE postal_code='1481638834'")).rows[0].n,1);
  assert.equal((await client.query("SELECT count(*)::integer n FROM customer_addresses WHERE postal_code='14811638834'")).rows[0].n,0);
  await client.query(correctedAddressSql);
  assert.equal((await client.query('SELECT count(*)::integer n FROM customer_addresses')).rows[0].n,addressCount);
  console.log('Address repair verified:',JSON.stringify(addressSummary));
  console.log(JSON.stringify({ passed: true, summary, verified: ['atomic rollback', 'ambiguous accounts', 'required existing accounts', 'phone formats', 'shared identity', 'all schedules and amounts', 'confirmed settlements', 'unknown dates', 'actual overpayment', 'catalog preservation', 'no side effects', 'idempotent retries', 'changed batch rejection'] }, null, 2));
} finally {
  await client?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  await admin.end();
}
