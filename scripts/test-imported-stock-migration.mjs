import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { resolve, join, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

// Disposable local PostgreSQL only. Never reads DATABASE_URL or downloads tools.
const bin = process.env.STOCK_TEST_PG_BIN || resolve('.local-pg-tool/node_modules/@embedded-postgres/windows-x64/native/bin');
const executable = name => join(bin, name + (process.platform === 'win32' ? '.exe' : ''));
if (!existsSync(executable('initdb'))) throw new Error('Set STOCK_TEST_PG_BIN to installed PostgreSQL binaries.');
const root = resolve(tmpdir());
const directory = mkdtempSync(join(root, 'onito-stock-migration-'));
const dataDir = join(directory, 'data');
const systemRoot = process.env.SystemRoot || 'C:\\Windows';
const env = { ...process.env, ...(process.platform === 'win32' ? { PATH: `${bin};${systemRoot}\\System32;${systemRoot}` } : {}) };
function run(name, args) {
  const result = spawnSync(executable(name), args, { encoding: 'utf8', windowsHide: true, env, timeout: 60000 });
  if (result.status !== 0) throw new Error(`${name}: ${result.error?.message || result.stdout + result.stderr}`);
}
const reservation = createServer();
reservation.listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(done => reservation.close(done));
let started = false;
let client;
try {
  run('initdb', ['-D', dataDir, '-U', 'stock_test', '-A', 'trust', '--encoding=UTF8', '--locale=C']);
  run('pg_ctl', ['-D', dataDir, '-l', join(directory, 'postgres.log'), '-w', 'start', '-o', `-h 127.0.0.1 -p ${port} -c shared_buffers=16MB -c max_connections=10 -c autovacuum=off`]);
  started = true;
  client = new pg.Client({ host: '127.0.0.1', port, user: 'stock_test', database: 'postgres', connectionTimeoutMillis: 5000 });
  await client.connect();
  await client.query(`
    CREATE TABLE orders (id UUID PRIMARY KEY, wp_order_id BIGINT);
    CREATE TABLE inventory (product_id UUID PRIMARY KEY, current_stock INT, reserved_stock INT, updated_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE inventory_transactions (
      id UUID PRIMARY KEY, product_id UUID REFERENCES inventory(product_id), order_id UUID,
      kind TEXT, quantity INT, reason TEXT, created_at TIMESTAMPTZ DEFAULT now()
    );`);
  const zeroProduct = randomUUID(), mixedProduct = randomUUID();
  await client.query('INSERT INTO inventory (product_id, current_stock, reserved_stock) VALUES ($1,0,57),($2,100,12)', [zeroProduct, mixedProduct]);
  async function order(imported) {
    const id = randomUUID();
    await client.query('INSERT INTO orders VALUES ($1,$2)', [id, imported ? 123 : null]);
    return id;
  }
  let tick = 0;
  async function movement(productId, orderId, kind, quantity) {
    await client.query('INSERT INTO inventory_transactions (id,product_id,order_id,kind,quantity,created_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [randomUUID(), productId, orderId, kind, quantity, new Date(Date.UTC(2026, 0, 1, 0, 0, tick++))]);
  }
  const first = await order(true), second = await order(true), native = await order(false);
  await movement(zeroProduct, first, 'reserved', 30);
  await movement(zeroProduct, second, 'reserved', 27);
  await movement(zeroProduct, null, 'added', 999); // manual movements are not order states
  await movement(mixedProduct, native, 'reserved', 7);
  const resized = await order(true);
  await movement(mixedProduct, resized, 'reserved', 2);
  await movement(mixedProduct, resized, 'reserved', 5); // latest quantity wins
  const sold = await order(true), released = await order(true);
  await movement(mixedProduct, sold, 'reserved', 10);
  await movement(mixedProduct, sold, 'sold', 10);
  await movement(mixedProduct, released, 'reserved', 9);
  await movement(mixedProduct, released, 'released', 9);

  const migration = readFileSync(resolve('apps/backend/prisma/migrations/20261029090000_release_imported_order_reservations/migration.sql'), 'utf8');
  await client.query(migration);
  const stock = async id => (await client.query('SELECT current_stock, reserved_stock FROM inventory WHERE product_id=$1', [id])).rows[0];
  assert.deepEqual(await stock(zeroProduct), { current_stock: 0, reserved_stock: 0 }, '57 imported holds disappear without adding saleable stock');
  assert.deepEqual(await stock(mixedProduct), { current_stock: 100, reserved_stock: 7 }, 'native holds and physical stock survive');
  const latestKind = async id => (await client.query('SELECT kind FROM inventory_transactions WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1', [id])).rows[0].kind;
  assert.equal(await latestKind(first), 'released');
  assert.equal(await latestKind(second), 'released');
  assert.equal(await latestKind(resized), 'released');
  assert.equal(await latestKind(native), 'reserved');
  assert.equal(await latestKind(sold), 'sold', 'completed imported sales must not restore physical stock');
  const count = async () => Number((await client.query('SELECT count(*) FROM inventory_transactions')).rows[0].count);
  const repairedCount = await count();
  await client.query(migration);
  assert.equal(await count(), repairedCount, 'repair can be retried without extra releases');
  assert.equal((await stock(mixedProduct)).reserved_stock, 7);

  // A mismatched counter must roll back the whole repair, preserving native stock.
  await movement(zeroProduct, await order(true), 'reserved', 1);
  await assert.rejects(client.query(migration), /exceed reserved_stock/);
  await client.query('ROLLBACK');
  assert.deepEqual(await stock(zeroProduct), { current_stock: 0, reserved_stock: 0 });
  assert.equal(await count(), repairedCount + 1);
  console.log('Imported stock migration passed on isolated PostgreSQL: 57 holds, mixed native stock, latest ledger state, retries and rollback.');
} finally {
  await client?.end();
  if (started) run('pg_ctl', ['-D', dataDir, '-m', 'fast', '-w', 'stop']);
  const target = resolve(directory);
  if (!target.startsWith(root + sep) || !target.split(sep).at(-1).startsWith('onito-stock-migration-')) throw new Error('Invalid test cleanup path');
  rmSync(target, { recursive: true, force: true });
}
