// Offline contract/regression tests: real Torob services, cryptography and HTTP controllers.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, randomUUID } = require('node:crypto');
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};
require('reflect-metadata');
const { Module, UnauthorizedException, ForbiddenException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { JwtService } = require('@nestjs/jwt');
const { FastifyAdapter } = require('@nestjs/platform-fastify');
const { TorobService } = require('../apps/backend/src/torob/torob.service.ts');
const { TorobAdminController, TorobFeedController, TorobTokenGuard, TorobAdminGuard } = require('../apps/backend/src/torob/torob.controller.ts');
const { AuthGuard } = require('../apps/backend/src/common/guards/auth.guard.ts');
const { verifyTorobJwt, encryptToken, decryptToken, signAttribution, readAttribution, ATTRIBUTION_SECONDS } = require('../apps/backend/src/torob/torob-security.ts');
const { parseFeedRequest, mapTorobProduct } = require('../apps/backend/src/torob/torob-feed.ts');
const { torobSettingsSchema, torobTransferSchema } = require('@onito/shared-types');
const admin = { id: randomUUID(), roles: ['admin'], permissions: [] };
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'pem' });
const now = 1800000000;
function jwt(claims = {}, header = {}) {
  const encoded = [ { alg: 'EdDSA', typ: 'JWT', v: 1, ...header }, { aud: 'api.example.ir', exp: now + 60, nbf: now - 60, ...claims } ].map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  return `${encoded}.${sign(null, Buffer.from(encoded), privateKey).toString('base64url')}`;
}
function matches(row, where = {}) {
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'OR') return condition.some(child => matches(row, child));
    if (key === 'AND') return condition.every(child => matches(row, child));
    const value = row[key];
    if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
      if ('not' in condition) return value !== condition.not;
      if ('in' in condition) return condition.in.includes(value);
      if ('gte' in condition) return value >= condition.gte;
      if ('gt' in condition) return value > condition.gt;
      if ('lt' in condition) return value < condition.lt;
      if ('lte' in condition) return value <= condition.lte;
      if ('none' in condition) return !value.some(child => matches(child, condition.none));
      return value != null && matches(value, condition);
    }
    return value === condition;
  });
}
const settings = { enabled: true, autoSync: true, orderTracking: true, actionTracking: true, mode: 'shop', storeUrl: 'https://example.ir', apiUrl: 'https://api.example.ir', adminUrl: 'https://admin.example.ir' };
const date = new Date('2026-11-01T00:00:00Z');
const products = Array.from({ length: 205 }, (_, index) => ({
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`, slug: `game-${index}`, titleFa: `بازی ${index}`, titleEn: 'Game', status: 'active', productType: 'regular', priceToman: 100000n, originalPriceToman: 120000n,
  categoryNames: ['بردگیم'], shortDescriptionFa: '<p>بازی رومیزی</p>', coverUrl: '/cover.jpg', galleryUrls: ['/cover.jpg', '/gallery.jpg', 'javascript:bad'], images: [], publisher: { status: 'active' }, campaigns: [],
  inventory: { currentStock: 5, reservedStock: 2, updatedAt: date }, createdAt: new Date(date.getTime() + index * 1000), updatedAt: date,
}));
products.push({ ...products[0], id: randomUUID(), slug: 'draft', status: 'draft' }, { ...products[0], id: randomUUID(), slug: 'archived', status: 'archived' }, { ...products[0], id: randomUUID(), slug: 'suspended-publisher', publisher: { status: 'suspended' } }, { ...products[0], id: randomUUID(), slug: 'campaign', campaigns: [{ status: 'active' }] });
let row = { id: 'default', settings, shopToken: encryptToken('shop-secret'), webhookToken: encryptToken('webhook-secret'), lastScanAt: new Date(), lastWebhookAt: null };
const jobs = [], audits = [];
const orders = [
  { id: 'paid', torobClid: 'clid-a', paymentStatus: 'paid', orderStatus: 'processing' },
  { id: 'cancelled', torobClid: 'clid-b', paymentStatus: 'pending', orderStatus: 'cancelled' },
  { id: 'pending', torobClid: 'clid-c', paymentStatus: 'pending', orderStatus: 'pending_payment' },
  { id: 'organic', torobClid: null, paymentStatus: 'paid', orderStatus: 'completed' },
  { id: 'payment-shell', torobClid: 'clid-a', parentOrderId: 'paid', paymentStatus: 'paid', orderStatus: 'completed' },
].map((o, i) => ({ parentOrderId: null, createdAt: new Date(date.getTime() + i * 1000), updatedAt: date, totalItemsToman: 200000n, sleevesTotalToman: 10000n, discountToman: 20000n, shippingFeeToman: 50000n, items: [{ product: products[0], unitPriceToman: 100000n, quantity: 2 }], ...o }));
function sorted(rows, orderBy = []) {
  return rows.sort((a, b) => { for (const field of Array.isArray(orderBy) ? orderBy : [orderBy]) { const [key, direction] = Object.entries(field)[0]; if (a[key] < b[key]) return direction === 'asc' ? -1 : 1; if (a[key] > b[key]) return direction === 'asc' ? 1 : -1; } return 0; });
}
const db = {
  torobIntegration: {
    findUnique: async () => row,
    update: async ({ data }) => Object.assign(row, data),
    upsert: async ({ create, update }) => row = row ? { ...row, ...update } : create,
  },
  product: {
    findMany: async ({ where, orderBy, take, skip = 0 }) => sorted(products.filter(p => matches(p, where)), orderBy).slice(skip, take ? skip + take : undefined),
    count: async ({ where }) => products.filter(p => matches(p, where)).length,
  },
  order: { findMany: async ({ where, orderBy, take }) => sorted(orders.filter(o => matches(o, where)), orderBy).slice(0, take), count: async ({ where }) => orders.filter(o => matches(o, where)).length },
  torobSyncJob: {
    create: async ({ data }) => { const job = { id: randomUUID(), status: 'pending', attempts: 0, error: null, createdAt: new Date(), nextAttemptAt: new Date(), ...data }; jobs.push(job); return job; },
    count: async ({ where }) => jobs.filter(j => matches(j, where)).length,
    findMany: async ({ take }) => jobs.slice(-take).reverse(),
    findFirst: async ({ where }) => jobs.find(j => matches(j, where)) || null,
    update: async ({ where, data }) => { const job = jobs.find(j => j.id === where.id); const { attempts, ...rest } = data; Object.assign(job, rest); if (attempts != null) job.attempts = typeof attempts === 'number' ? attempts : job.attempts + attempts.increment; return job; },
    updateMany: async ({ where, data }) => { const targets = jobs.filter(j => matches(j, where)); targets.forEach(j => Object.assign(j, data)); return { count: targets.length }; },
    deleteMany: async () => ({ count: 0 }),
  },
  $transaction: async fn => fn(db),
  $queryRaw: async (strings, offset) => strings[0].includes('advisory') ? [{ locked: true }] : sorted(products.filter(p => matches(p, { status: 'active', publisher: { status: 'active' }, campaigns: { none: { status: 'active' } } })), [{ updatedAt: 'desc' }, { id: 'desc' }]).slice(offset, offset + 100).map(p => ({ id: p.id })),
};
const service = new TorobService(db, { write: async entry => audits.push(entry) });
const originalFetch = global.fetch;
async function main() {
  verifyTorobJwt(jwt(), '1', 'api.example.ir', pub, now);
  verifyTorobJwt(jwt({}, { v: '1' }), '1', 'api.example.ir', pub, now);
  // Support's signed fixture (2026-11-07): use its validity window so this stays deterministic.
  const supportToken = 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCIsInYiOiIxIn0.eyJhdWQiOiJvbml0by5pciIsImV4cCI6MTc5NDE0OTExMSwibmJmIjoxNzk0MDI4ODExfQ.cfqM3541Fmy3R82EaRhQ8hNc9FbVIO6pMJMtlo7x6ZI93rnlYXRTYO3exNOYxgG-IaQ2E4rj7pPPxeixFBr0Cg';
  verifyTorobJwt(supportToken, '1', 'onito.ir', undefined, 1794028811);
  assert.throws(() => verifyTorobJwt(supportToken, '1', 'api.onito.ir', undefined, 1794028811), UnauthorizedException);
  assert.throws(() => verifyTorobJwt(supportToken, '1', 'onito.ir', undefined, 1794028810), UnauthorizedException);
  assert.throws(() => verifyTorobJwt(supportToken, '1', 'onito.ir', undefined, 1794149111), UnauthorizedException);
  const changedAudience = supportToken.split('.');
  changedAudience[1] = Buffer.from(JSON.stringify({ aud: 'api.onito.ir', exp: 1794149111, nbf: 1794028811 })).toString('base64url');
  assert.throws(() => verifyTorobJwt(changedAudience.join('.'), '1', 'api.onito.ir', undefined, 1794028811), UnauthorizedException);
  for (const [token, version, audience] of [[jwt({ exp: now }), '1', 'api.example.ir'], [jwt({ nbf: now + 1 }), '1', 'api.example.ir'], [jwt({ aud: 'other.ir' }), '1', 'api.example.ir'], [jwt({ exp: null }), '1', 'api.example.ir'], [jwt({ nbf: null }), '1', 'api.example.ir'], [jwt({}, { alg: 'none' }), '1', 'api.example.ir'], [jwt({}, { v: 2 }), '1', 'api.example.ir'], [jwt(), '2', 'api.example.ir'], ['broken', '1', 'api.example.ir'], [jwt().slice(0, -10) + 'tampered', '1', 'api.example.ir']]) assert.throws(() => verifyTorobJwt(token, version, audience, pub, now));
  const token = encryptToken('confidential'); assert.equal(decryptToken(token), 'confidential'); assert(!token.includes('confidential'));
  const parts = token.split('.'); parts[1] = Buffer.alloc(16).toString('base64url'); assert.throws(() => decryptToken(parts.join('.')));
  const receipt = signAttribution('clid_123', now * 1000);
  assert.equal(readAttribution(receipt, now * 1000 + 1), 'clid_123');
  assert.equal(readAttribution(receipt, (now + ATTRIBUTION_SECONDS) * 1000), null);
  assert.equal(readAttribution(receipt, now * 1000 - 1), null);
  assert.equal(readAttribution(receipt + 'bad', now * 1000), null);
  for (const body of [{}, { page: 1 }, { page: 0, sort: 'date_added_desc' }, { sort: 'product_id_desc', page: 1 }, { sort: 'product_id_desc', limit: 10 }, { page_urls: [] }, { page_uniques: ['x'], page: 1 }, { cursor: 'invalid', sort: 'product_id_desc' }]) assert.throws(() => parseFeedRequest(body));
  for (const body of [{ page: 1, sort: 'date_added_desc' }, { page_uniques: ['x'] }, { page_urls: ['https://example.ir/shop/x'] }, { sort: 'product_id_desc' }]) assert(parseFeedRequest(body));
  assert.equal(torobSettingsSchema.safeParse({ ...settings, apiUrl: 'https://api.example.ir/path' }).success, false);
  assert.equal(torobTransferSchema.safeParse({ destination: 'other.ir', amount: 1, request_id: 'valid-id' }).success, true);
  assert.equal(torobTransferSchema.safeParse({ destination: 'other.ir', amount: 10000001, request_id: 'valid' }).success, false);
  const mapped = mapTorobProduct(products[0], settings.storeUrl);
  assert.equal(mapped.current_price, 100000); assert.equal(mapped.old_price, 120000); assert.equal(mapped.short_desc, 'بازی رومیزی'); assert.deepEqual(mapped.image_links, ['https://example.ir/cover.jpg', 'https://example.ir/gallery.jpg']);
  for (const change of [{ productType: 'coming_soon' }, { productType: 'out_of_stock' }, { inventory: { currentStock: 5, reservedStock: 5, updatedAt: date } }]) { const p = mapTorobProduct({ ...products[0], ...change }, settings.storeUrl); assert.equal(p.availability, false); assert.equal(p.current_price, 0); }
  assert.equal(mapTorobProduct({ ...products[0], inventory: null }, settings.storeUrl).availability, true);
  const page1 = await service.feed({ page: 1, sort: 'date_added_desc' }); assert.equal(page1.total, 205); assert.equal(page1.products.length, 100); assert.equal(page1.max_pages, 3);
  assert.equal((await service.feed({ page: 3, sort: 'date_added_desc' })).products.length, 5);
  assert.equal((await service.feed({ page: 1, sort: 'date_updated_desc' })).products.length, 100);
  let cursor, ids = [];
  do { const page = await service.feed({ sort: 'product_id_desc', ...(cursor ? { cursor } : {}) }); ids.push(...page.products.map(p => p.page_unique)); cursor = page.next_cursor; } while (cursor);
  assert.equal(ids.length, 205); assert.equal(new Set(ids).size, 205);
  assert.equal((await service.feed({ page_urls: ['https://example.ir/shop/game-0?torob_clid=click'] })).products[0].page_unique, products[0].id);
  assert.equal((await service.feed({ page_urls: ['https://foreign.ir/shop/game-0'] })).products.length, 0);
  assert.equal((await service.feed({ page_uniques: [products[205].id, 'not-a-uuid'] })).products.length, 0);
  const pulled = await service.orders({ since: '2026-10-31T00:00:00Z', limit: 1000 });
  assert.equal(pulled.data.length, 2); assert.equal(pulled.data[0].order_value, 190000); assert.equal(pulled.data[0].shipping_amount, 50000); assert.equal(pulled.data[1].status, 'cancelled'); assert(!JSON.stringify(pulled).includes('phone'));
  const actions = await service.orders({ since: '2026-10-31T00:00:00Z', limit: 1 }, true); assert.equal(actions.data.length, 1); assert.equal(actions.data[0].action_type, 'purchase');
  row.settings = { ...settings, orderTracking: false };
  await assert.rejects(service.authenticate(undefined, undefined, 'api.example.ir', 'orderTracking'), ForbiddenException);
  row.settings = settings;
  await assert.rejects(service.authenticate(undefined, '1', 'wrong-host.ir', 'enabled'), ForbiddenException);
  await assert.rejects(service.authenticate('broken', '1', 'api.example.ir', 'enabled'), UnauthorizedException);
  const publicStatus = await service.status(); assert(!JSON.stringify(publicStatus).includes('shop-secret')); assert(publicStatus.settings.hasShopToken);
  await service.save({ ...settings }, admin); assert.equal(decryptToken(row.shopToken), 'shop-secret');
  assert(!JSON.stringify(audits).includes('shop-secret'));
  assert.equal((await service.sync(admin)).queued, 208); assert.deepEqual(jobs.map(j => j.itemCount), [100, 100, 8]);
  await assert.rejects(service.sync(admin));
  let calls = [];
  global.fetch = async (url, options) => { calls.push({ url: String(url), options }); return new Response('{"message":"success"}', { status: 200, headers: { 'Content-Type': 'application/json' } }); };
  await service.tick(); assert.equal(jobs[0].status, 'sent'); assert.equal(calls.length, 1); assert.equal(JSON.parse(calls[0].options.body).items.length, 100); assert.equal(calls[0].options.headers.Authorization, 'Bearer webhook-secret');
  await service.tick(); assert.equal(calls.length, 1, 'persisted webhook spacing prevents immediate next send');
  row.lastWebhookAt = null;
  global.fetch = async () => new Response('{"detail":"webhook-secret"}', { status: 429 });
  await service.tick(); assert.equal(jobs[1].status, 'pending'); assert.equal(jobs[1].attempts, 1); assert(jobs[1].nextAttemptAt > new Date()); assert(!jobs[1].error.includes('secret'));
  jobs[1].attempts = 7; jobs[1].nextAttemptAt = new Date(0); row.lastWebhookAt = null;
  await service.tick(); assert.equal(jobs[1].status, 'failed');
  await service.retry(admin); assert.equal(jobs[1].status, 'pending'); assert.equal(jobs[1].attempts, 0);
  calls = [];
  global.fetch = async (url, options) => { calls.push({ url: String(url), options }); return new Response('{"domain":"example.ir"}', { headers: { 'Content-Type': 'application/json' } }); };
  await service.shop('shop/'); assert.equal(new URL(calls[0].url).hostname, 'api.torob.com'); assert.equal(new URL(calls[0].url).searchParams.get('domain'), 'example.ir'); assert.equal(calls[0].options.headers.Authorization, 'Bearer shop-secret'); assert.equal(calls[0].options.redirect, 'error');
  row.settings = { ...settings, mode: 'generator' };
  global.fetch = async () => new Response(JSON.stringify({ connection_id: products[0].id, status: 'pending', approve_url: 'https://api.torob.com/approve', shop_domain: 'example.ir' }), { headers: { 'Content-Type': 'application/json' } });
  const connected = await service.connect(admin); assert.equal(connected.state, row.connectionState);
  await assert.rejects(service.connection({ ...admin, id: 'other' }, 'confirm', { connection_id: row.connectionId, code: 'x'.repeat(43), state: row.connectionState }), ForbiddenException);
  await assert.rejects(service.connection(admin, 'confirm', { connection_id: row.connectionId, code: 'x'.repeat(43), state: 'wrong' }), ForbiddenException);
  // Exercise Nest route metadata, status codes, validation and authorization.
  const realAuthenticate = service.authenticate.bind(service);
  service.authenticate = async (token, ...rest) => {
    if (token === 'test-only-valid') return;
    return realAuthenticate(token, ...rest);
  };
  class TestModule {}
  Module({ controllers: [TorobFeedController, TorobAdminController], providers: [
    { provide: TorobService, useValue: service }, TorobAdminGuard,
    { provide: JwtService, useValue: { verify(token) { return { sub: admin.id, roles: token === 'admin' ? ['admin'] : ['publisher'], permissions: [] }; } } },
    AuthGuard, TorobTokenGuard,
  ] })(TestModule);
  const app = await NestFactory.create(TestModule, new FastifyAdapter(), { logger: ['error'], abortOnError: false });
  try {
    app.setGlobalPrefix('api'); await app.init(); await app.getHttpAdapter().getInstance().ready();
    const inject = options => app.getHttpAdapter().getInstance().inject(options);
    const auth = { 'x-torob-token': 'test-only-valid' };
    let response = await inject({ method: 'POST', url: '/api/torob/v3/products', headers: auth, payload: { page: 1, sort: 'date_added_desc' } }); assert.equal(response.statusCode, 200); assert.equal(response.json().api_version, 'torob_api_v3');
    response = await inject({ method: 'POST', url: '/api/torob/v3/products', headers: auth, payload: {} }); assert.equal(response.statusCode, 400); assert.equal(typeof response.json().error, 'string');
    response = await inject({ method: 'POST', url: '/api/torob/v3/products', headers: { host: 'api.example.ir' }, payload: { page: 1, sort: 'date_added_desc' } }); assert.equal(response.statusCode, 401);
    response = await inject({ method: 'GET', url: '/api/torob/v1/orders?purchase_timestamp_gt=2026-10-31T00:00:00.000000Z&limit=1000', headers: auth }); assert.equal(response.statusCode, 200); assert.equal(response.json().data.length, 2);
    response = await inject({ method: 'GET', url: '/api/torob/v1/orders?limit=1001', headers: auth }); assert.equal(response.statusCode, 400);
    response = await inject({ method: 'GET', url: '/api/v1/torob/status' }); assert.equal(response.statusCode, 401);
    response = await inject({ method: 'GET', url: '/api/v1/torob/status', headers: { authorization: 'Bearer publisher' } }); assert.equal(response.statusCode, 403);
    response = await inject({ method: 'GET', url: '/api/v1/torob/status', headers: { authorization: 'Bearer admin' } }); assert.equal(response.statusCode, 200);
  } finally { await app.close(); }
  // Real Next route handlers: proxy-safe same-origin check and cookie forwarding.
  const ModuleLoader = require('node:module');
  const originalLoad = ModuleLoader._load;
  let backendRequest, receiptResult = { token: signAttribution('proxy-test') };
  try {
    ModuleLoader._load = function(request, ...args) {
      if (request === '@/src/lib/backend-proxy') return {
        backendFetch: async (url, init) => { backendRequest = { url, ...init }; return url.includes('attribution') ? receiptResult : { success: true, data: { id: 'order' } }; },
        authHeader: token => ({ Authorization: `Bearer ${token}` }),
      };
      if (request === '@/src/lib/order-mapper') return { mapBackendOrder: row => row, mapBackendOrders: rows => rows };
      return originalLoad.call(this, request, ...args);
    };
    const { NextRequest } = require('next/server');
    const capture = require('../app/api/torob-attribution/route.ts').POST;
    const checkout = require('../app/api/orders/route.ts').POST;
    const captureRequest = (origin = 'https://example.ir') => new NextRequest('http://internal:3000/api/torob-attribution', { method: 'POST', headers: { host: 'internal:3000', origin, 'x-forwarded-host': 'example.ir', 'x-forwarded-proto': 'https', 'content-type': 'application/json' }, body: JSON.stringify({ clid: 'proxy-test' }) });
    let response = await capture(captureRequest());
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie');
    assert(cookie.includes('HttpOnly')); assert(cookie.includes('Secure')); assert(cookie.includes('Max-Age=604800')); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await capture(captureRequest('https://other.ir'))).status, 403);
    receiptResult = { token: null };
    assert.equal((await capture(captureRequest())).headers.get('set-cookie'), null, 'disabled tracking never writes a receipt');
    response = await checkout(new Request('http://localhost/api/orders', { method: 'POST', headers: { authorization: 'Bearer fixture', cookie: `other=1; onito_torob=${signAttribution('checkout-test')}`, 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ gameId: products[0].id, quantity: 1 }], torobAttribution: 'untrusted-body-value' }) }));
    assert.equal(response.status, 200);
    assert.equal(readAttribution(JSON.parse(backendRequest.body).torobAttribution), 'checkout-test', 'checkout forwards the signed HttpOnly cookie instead of client attribution');
  } finally { ModuleLoader._load = originalLoad; }
  console.log('Torob contracts passed: Ed25519/JWT, encrypted tokens, signed 7-day attribution, strict feed pagination, inventory, private order/action pulls, durable batching/retry, upstream headers, generator state, HTTP/admin access, proxy-safe cookies and checkout forwarding.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { global.fetch = originalFetch; });
