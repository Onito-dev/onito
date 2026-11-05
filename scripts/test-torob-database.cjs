// Disposable LOCAL Postgres database: migration deployment and real Prisma contract checks.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { Client } = require('pg');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true } }).outputText, filename);
};
require('reflect-metadata');
const { PrismaClient } = require('@prisma/client');
const { TorobService } = require('../apps/backend/src/torob/torob.service.ts');
const { hashPassword } = require('../apps/backend/src/auth/crypto.util.ts');
const { signAttribution } = require('../apps/backend/src/torob/torob-security.ts');
const database = `onito_torob_test_${randomUUID().replaceAll('-', '')}`;
const localUrl = `postgresql://postgres:postgres@127.0.0.1:55432/${database}`;
const local = new Client({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:55432/postgres', connectionTimeoutMillis: 3000 });
let prisma, created = false;
async function main() {
  await local.connect();
  assert(/^onito_torob_test_[a-f0-9]{32}$/.test(database));
  await local.query(`CREATE DATABASE "${database}"`); created = true;
  const migration = spawnSync(process.execPath, [path.resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--schema', path.resolve('apps/backend/prisma/schema.prisma')], { env: { ...process.env, DATABASE_URL: localUrl }, encoding: 'utf8' });
  if (migration.status !== 0) throw new Error(`Migration failed:\n${migration.stdout}\n${migration.stderr}`);
  console.log('All repository migrations deployed on a disposable local database.');
  prisma = new PrismaClient({ datasourceUrl: localUrl });
  const publisher = await prisma.publisher.create({ data: { slug: 'torob-test-publisher', nameFa: 'ناشر آزمایشی' } });
  const product = await prisma.product.create({ data: { publisherId: publisher.id, slug: 'torob-test-game', titleFa: 'بازی آزمایشی ترب', status: 'active', priceToman: 350000n, coverUrl: 'https://example.ir/game.jpg', inventory: { create: { currentStock: 10, reservedStock: 0 } } } });
  const user = await prisma.user.create({ data: { phone: '+989100000001', displayName: 'مدیر آزمایشی ترب', passwordHash: hashPassword('TorobTestOnly!2026'), customer: { create: {} } } });
  const role = await prisma.role.create({ data: { slug: 'admin', nameFa: 'مدیر' } });
  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
  const customer = await prisma.customer.findUniqueOrThrow({ where: { userId: user.id } });
  const actor = { id: user.id, roles: ['admin'], permissions: [] };
  const audit = { write: async () => undefined };
  const service = new TorobService(prisma, audit);
  const settings = { enabled: true, autoSync: true, orderTracking: true, actionTracking: true, mode: 'shop', storeUrl: 'https://example.ir', apiUrl: 'http://localhost:4310', adminUrl: 'http://localhost:3101' };
  await service.save({ ...settings, shopToken: 'fixture-not-real', webhookToken: 'fixture-not-real' }, actor);
  const status = await service.status(); assert.equal(status.productCount, 1);
  assert.equal((await service.feed({ page_uniques: ['------------------------------------', 'not-a-uuid'] })).products.length, 0);
  const feed = await service.feed({ page: 1, sort: 'date_updated_desc' }); assert.equal(feed.products[0].current_price, 350000); assert.equal(feed.products[0].availability, true);
  await prisma.inventory.update({ where: { productId: product.id }, data: { reservedStock: 10 } });
  const updated = await service.feed({ page: 1, sort: 'date_updated_desc' }); assert.equal(updated.products[0].availability, false); assert.equal(updated.products[0].current_price, 0);
  const order = await prisma.order.create({ data: { orderNumber: `TOROB-${randomUUID()}`, customerId: customer.id, torobClid: 'real-db-attribution', totalItemsToman: 350000n, finalPayableToman: 350000n, paymentStatus: 'paid', orderStatus: 'completed', items: { create: { productId: product.id, titleFa: product.titleFa, unitPriceToman: 350000n, lineTotalToman: 350000n, quantity: 1 } } } });
  let orders = await service.orders({ since: '2020-01-01T00:00:00Z', limit: 100 }); assert.equal(orders.data.length, 1); assert.equal(orders.data[0].torob_clid, 'real-db-attribution');
  await prisma.order.update({ where: { id: order.id }, data: { orderStatus: 'cancelled' } });
  orders = await service.orders({ since: '2020-01-01T00:00:00Z', limit: 100 }); assert.equal(orders.data[0].status, 'cancelled');
  assert.equal((await service.sync(actor)).queued, 1);
  const originalFetch = global.fetch;
  try {
    global.fetch = async () => new Response('{"message":"success"}');
    await service.tick();
    assert.equal(await prisma.torobSyncJob.count({ where: { status: 'sent' } }), 1);
    assert(await prisma.torobIntegration.findUniqueOrThrow({ where: { id: 'default' } }).then(row => row.lastScanAt));
  } finally { global.fetch = originalFetch; }
  const row = await prisma.torobIntegration.findUniqueOrThrow({ where: { id: 'default' } }); assert(!row.shopToken.includes('fixture-not-real'));
  await service.save({ ...settings, enabled: false, autoSync: false }, actor);
  assert((await prisma.order.findUnique({ where: { id: order.id } })).torobClid);
  console.log('Real database checks passed: schema migration, feed/update ordering, inventory changes, attributed/cancelled orders, encrypted settings, queue and worker transaction.');
  if (process.argv.includes('--keep')) {
    fs.writeFileSync(path.join(require('node:os').tmpdir(), 'onito-torob-validation.json'), JSON.stringify({ database, localUrl, userId: user.id, attribution: signAttribution('browser-fixture') }));
    console.log('Disposable database retained for local UI verification.'); created = false;
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await prisma?.$disconnect();
  if (created) await local.query(`DROP DATABASE "${database}" WITH (FORCE)`);
  await local.end();
});
