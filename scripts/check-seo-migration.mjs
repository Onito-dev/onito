import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { resolve, join, sep } from 'node:path';
import pg from 'pg';

// An isolated, disposable Postgres instance. Never reads DATABASE_URL.
const bin = process.env.SEO_TEST_PG_BIN || resolve('.local-pg-tool/node_modules/@embedded-postgres/windows-x64/native/bin');
const executable = name => join(bin, name + (process.platform === 'win32' ? '.exe' : ''));
if (!existsSync(executable('initdb'))) throw new Error('Set SEO_TEST_PG_BIN to installed PostgreSQL binaries. This test never downloads them.');
const root = resolve(tmpdir());
const directory = mkdtempSync(join(root, 'onito-seo-migration-'));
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
  run('initdb', ['-D', dataDir, '-U', 'seo_test', '-A', 'trust', '--encoding=UTF8', '--locale=C']);
  run('pg_ctl', ['-D', dataDir, '-l', join(directory, 'postgres.log'), '-w', 'start', '-o', `-h 127.0.0.1 -p ${port} -c shared_buffers=16MB -c max_connections=10 -c autovacuum=off`]);
  started = true;
  client = new pg.Client({ host: '127.0.0.1', port, user: 'seo_test', database: 'postgres', connectionTimeoutMillis: 5000 });
  await client.connect();
  await client.query(`CREATE TABLE products (
    id UUID PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title_en TEXT, short_description_fa TEXT,
    description_fa TEXT, cover_url TEXT, video_url TEXT, features_fa JSONB NOT NULL DEFAULT '[]',
    contents_list_fa JSONB NOT NULL DEFAULT '[]', gallery_urls JSONB NOT NULL DEFAULT '[]', payload JSONB
  );
  CREATE TABLE categories (id UUID PRIMARY KEY, name_fa TEXT, sort_order INT);
  CREATE TABLE product_categories (product_id UUID, category_id UUID);`);
  const legacyId = '11111111-1111-4111-8111-111111111111';
  const currentId = '22222222-2222-4222-8222-222222222222';
  const legacy = { titleEn: 'Legacy', shortDescriptionFa: 'خلاصه قبلی', descriptionFa: 'متن قبلی', featuresFa: ['ویژگی'], contentsListFa: ['کارت'], categories: ['خانوادگی'], mechanisms: ['مدیریت دست'], images: { cover: '/old.jpg', gallery: ['/old-gallery.jpg'] } };
  await client.query('INSERT INTO products (id, slug, payload) VALUES ($1, $2, $3)', [legacyId, 'legacy', legacy]);
  await client.query("INSERT INTO products (id, slug, description_fa, cover_url, gallery_urls, payload) VALUES ($1, 'current', 'متن جدید', '/new.jpg', '[\"/new-gallery.jpg\"]', $2)", [currentId, legacy]);
  await client.query("INSERT INTO categories VALUES ('33333333-3333-4333-8333-333333333333', 'دسته ثبت‌شده', 0)");
  await client.query("INSERT INTO product_categories VALUES ($1, '33333333-3333-4333-8333-333333333333')", [currentId]);
  await client.query(readFileSync(resolve('apps/backend/prisma/migrations/20261026220000_storefront_seo/migration.sql'), 'utf8'));
  const { rows } = await client.query('SELECT * FROM products ORDER BY slug');
  const old = rows.find(row => row.slug === 'legacy');
  const current = rows.find(row => row.slug === 'current');
  assert.equal(old.description_fa, 'متن قبلی');
  assert.equal(old.cover_url, '/old.jpg');
  assert.deepEqual(old.gallery_urls, ['/old-gallery.jpg']);
  assert.deepEqual(old.category_names, ['خانوادگی']);
  assert.deepEqual(old.mechanism_names, ['مدیریت دست']);
  assert.equal(current.description_fa, 'متن جدید');
  assert.equal(current.cover_url, '/new.jpg');
  assert.deepEqual(current.gallery_urls, ['/new-gallery.jpg']);
  assert.deepEqual(current.category_names, ['دسته ثبت‌شده']);
  assert.equal((await client.query('SELECT * FROM product_slugs')).rowCount, 2);
  await assert.rejects(client.query('INSERT INTO product_slugs VALUES ($1, $2)', ['legacy', currentId]), error => error.code === '23505');
  await client.query('DELETE FROM products WHERE id=$1', [legacyId]);
  assert.equal((await client.query('SELECT * FROM product_slugs WHERE product_id=$1', [legacyId])).rowCount, 0);
  console.log('SEO migration passed on isolated PostgreSQL: backfill, preserved edits, category relations, unique aliases and cascade.');
} finally {
  await client?.end();
  if (started) run('pg_ctl', ['-D', dataDir, '-m', 'fast', '-w', 'stop']);
  const target = resolve(directory);
  if (!target.startsWith(root + sep) || !target.split(sep).at(-1).startsWith('onito-seo-migration-')) throw new Error('Invalid test cleanup path');
  rmSync(target, { recursive: true, force: true });
}
