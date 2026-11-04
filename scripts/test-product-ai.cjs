// Offline integration: real Nest guards/routes, HTML extraction, AI import and
// disk-backed AVIF conversion. No AI key, database or external network required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true,
    },
  });
  module._compile(outputText, filename);
};
require('reflect-metadata');
const { Module, BadRequestException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { FastifyAdapter } = require('@nestjs/platform-fastify');
const { JwtModule, JwtService } = require('@nestjs/jwt');
const sharp = require('sharp');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const { randomUUID } = require('node:crypto');
const { ProductAiController, ProductAiAdminGuard } = require('../apps/backend/src/products/product-ai.controller.ts');
const { ProductAiService, parseProductAiResponse, extractProductSource } = require('../apps/backend/src/products/product-ai.service.ts');
const { ProductAiRemoteService, publicWebUrl, isPublicAddress } = require('../apps/backend/src/products/product-ai-remote.service.ts');
const { UploadsService } = require('../apps/backend/src/uploads/uploads.service.ts');
const { UploadsController } = require('../apps/backend/src/uploads/uploads.controller.ts');
const { createProductBodySchema } = require('@onito/shared-types');

const product = {
  titleFa: 'بازی رومیزی کاتان', titleEn: 'Catan', slug: 'catan-base',
  shortDescriptionFa: 'کاتان یک بازی رومیزی برای ساخت سکونتگاه و مبادله منابع است.',
  descriptionFa: '## معرفی بازی\nدر کاتان با مدیریت منابع و ساخت مسیرها برای کسب امتیاز تلاش می‌کنید.\n\n## روش بازی\nبازیکنان منابع را مبادله می‌کنند.\n\n## پرسش‌های متداول\n### چند نفر می‌توانند بازی کنند؟\nنسخه پایه برای ۳ تا ۴ بازیکن است.',
  seoTitle: 'خرید بازی رومیزی کاتان | معرفی و مشخصات بازی',
  seoDescription: 'با بازی رومیزی کاتان آشنا شوید؛ مشخصات بازیکنان، زمان بازی و مکانیزم‌های ساخت‌وساز و مبادله منابع را پیش از خرید بررسی کنید.',
  minPlayers: 3, maxPlayers: 4, minAge: 10, minPlaytimeMin: 60, maxPlaytimeMin: 120,
  featuresFa: ['مدیریت منابع', 'مبادله بین بازیکنان'], contentsListFa: ['کاشی‌های زمین', 'کارت‌های منابع'],
  categories: ['استراتژی'], mechanisms: ['مبادله', 'تاس‌ریزی'], language: null,
};
const sourceHtml = Buffer.from(`<html><head><meta charset="utf-8"><title>Catan | بازی کاتان</title><meta property="og:image" content="/cover.png"><meta name="description" content="بازی رومیزی کاتان"></head><body><nav>REMOVE_NAV</nav><main><h1>کاتان</h1><p>${'Build settlements and trade resources in Catan. '.repeat(8)}</p><p>بازی برای ۳ تا ۴ بازیکن مناسب است.</p><img data-src="/gallery.webp"><img src="/tiny.png" width="20" height="20"><img src="http://127.0.0.1/private.png"></main><script>REMOVE_SCRIPT</script><footer>REMOVE_FOOTER</footer></body></html>`);
const result = { product, imageUrls: ['https://games.example.org/cover.png', 'https://games.example.org/gallery.webp'], notes: ['زبان نسخه فارسی در منابع تأیید نشده است.'] };

async function networkChecks() {
  const remote = new ProductAiRemoteService();
  for (const address of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1']) {
    assert.equal(isPublicAddress(address), false, `private address rejected: ${address}`);
  }
  assert.equal(isPublicAddress('8.8.8.8'), true);
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
  for (const url of ['http://127.1/x', 'http://2130706433/x', 'http://[::1]/', 'file:///etc/passwd', 'https://user:secret@example.org/', 'http://example.org:4200/', 'http://localhost./', 'http://service.internal/']) {
    assert.throws(() => publicWebUrl(url), BadRequestException);
  }
  const dns = require('node:dns/promises');
  const https = require('node:https');
  const originalLookup = dns.lookup;
  const originalRequest = https.request;
  try {
    dns.lookup = async () => [{ address: '127.0.0.1', family: 4 }];
    await assert.rejects(remote.download('https://www.example.org/', 'html'), /داخلی/);
    dns.lookup = async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }];
    await assert.rejects(remote.download('https://www.example.org/', 'html'), /داخلی/);
    dns.lookup = async () => [{ address: '8.8.8.8', family: 4 }];
    let requests = 0;
    let fixture = { status: 200, headers: { 'content-type': 'text/html' }, chunks: [sourceHtml] };
    https.request = (url, options, callback) => {
      requests++;
      assert.equal(options.agent, false, 'no unverified connection pooling');
      assert.equal(options.headers.authorization, undefined);
      options.lookup(url.hostname, {}, (err, address, family) => {
        assert.equal(err, null); assert.equal(address, '8.8.8.8'); assert.equal(family, 4);
      });
      options.lookup(url.hostname, { all: true }, (err, addresses) => assert.deepEqual(addresses, [{ address: '8.8.8.8', family: 4 }]));
      const req = new EventEmitter();
      req.end = () => queueMicrotask(() => {
        const res = Readable.from(fixture.chunks);
        res.statusCode = fixture.status;
        res.headers = fixture.headers;
        callback(res);
      });
      return req;
    };
    assert.equal((await remote.download('https://www.example.org/', 'html')).buffer.toString(), sourceHtml.toString());
    fixture = { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' }, chunks: [] };
    await assert.rejects(remote.download('https://www.example.org/', 'html'), /عمومی/);
    fixture = { status: 302, headers: { location: '/loop' }, chunks: [] };
    requests = 0;
    await assert.rejects(remote.download('https://www.example.org/', 'html'), /تغییر مسیر/);
    assert.equal(requests, 4, 'bounded redirect count');
    fixture = { status: 200, headers: { 'content-type': 'text/html' }, chunks: [Buffer.alloc(2 * 1024 * 1024 + 1)] };
    await assert.rejects(remote.download('https://www.example.org/', 'html'), /حجم/);
    fixture = { status: 200, headers: { 'content-type': 'text/html' }, chunks: [sourceHtml] };
    await assert.rejects(remote.download('https://www.example.org/image', 'image'), /نوع محتوا/);
  } finally { dns.lookup = originalLookup; https.request = originalRequest; }
}

async function createFixtureApp() {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'onito-product-ai-'));
  const priorDir = process.env.UPLOAD_DIR;
  const priorPublicBase = process.env.UPLOAD_PUBLIC_BASE_URL;
  process.env.UPLOAD_DIR = temporary;
  process.env.UPLOAD_PUBLIC_BASE_URL = 'http://127.0.0.1:4211';
  const image = await sharp({ create: { width: 480, height: 320, channels: 3, background: '#7c3aed' } }).png().toBuffer();
  const remote = { download: async (url, kind) => {
    if (url.includes('blocked')) throw new BadRequestException('این سایت دسترسی را محدود کرده است.');
    if (url.includes('broken-image')) return { buffer: Buffer.from('not an image'), url, contentType: 'image/png' };
    if (url.includes('fake-svg')) return { buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'), url, contentType: 'image/png' };
    return { buffer: kind === 'html' ? sourceHtml : image, url, contentType: kind === 'html' ? 'text/html; charset=utf-8' : 'image/png' };
  } };
  class FixtureModule {}
  Module({
    imports: [JwtModule.register({ secret: randomUUID(), global: true })],
    controllers: [ProductAiController, UploadsController],
    providers: [ProductAiService, ProductAiAdminGuard, UploadsService, { provide: ProductAiRemoteService, useValue: remote }],
  })(FixtureModule);
  const app = await NestFactory.create(FixtureModule, new FastifyAdapter(), { logger: false });
  app.setGlobalPrefix('api');
  const jwt = app.get(JwtService);
  const user = { sub: randomUUID(), roles: ['admin'], permissions: [] };
  const token = jwt.sign(user);
  const fastify = app.getHttpAdapter().getInstance();
  // Optional browser fixture endpoints are isolated from the actual store/DB.
  fastify.post('/api/v1/auth/login', async () => ({ success: true, data: { accessToken: token, refreshToken: 'fixture-only' } }));
  fastify.post('/api/v1/auth/logout', async () => ({ success: true, data: {} }));
  fastify.get('/api/v1/me', async () => ({ success: true, data: { user: { id: user.sub, displayName: 'ادمین آزمایشی' }, roles: ['admin'], permissions: [], publisherId: null } }));
  fastify.get('/api/v1/publishers', async () => ({ success: true, data: { data: [{ id: '00000000-0000-4000-8000-000000000001', nameFa: 'ناشر آزمایشی' }], total: 1 } }));
  fastify.get('/api/v1/payment-plans', async () => ({ success: true, data: [] }));
  fastify.get('/api/v1/notifications/unread-count', async () => ({ success: true, data: { count: 0 } }));
  fastify.get('/api/v1/products', async () => ({ success: true, data: { data: [], total: 0, totalPages: 1 } }));
  fastify.post('/api/v1/products', async (req, reply) => {
    const parsed = createProductBodySchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(parsed.error.flatten());
    return reply.code(201).send({ success: true, data: { ...parsed.data, id: randomUUID() } });
  });
  fastify.get('/fixture-response', async (_req, reply) => reply.type('text/plain; charset=utf-8').send(JSON.stringify(result)));
  await app.init();
  return { app, fastify, token, jwt, temporary, priorDir, priorPublicBase };
}

async function main() {
  await networkChecks();
  const source = extractProductSource(sourceHtml, 'https://games.example.org/catan');
  assert.match(source.text, /۳ تا ۴/);
  assert.doesNotMatch(source.text, /REMOVE_/);
  assert.deepEqual(source.imageUrls, ['https://games.example.org/cover.png', 'https://games.example.org/gallery.webp']);
  assert.equal(extractProductSource(Buffer.from(`<main>${'بازی کاتان '.repeat(2000)}</main>`), 'https://games.example.org/').truncated, true);
  assert.throws(() => extractProductSource(Buffer.from('<title>Just a moment...</title><body>Challenge</body>'), 'https://games.example.org/'), /محدود/);
  const decoded = parseProductAiResponse('```json\n' + JSON.stringify({ ...result, product: { ...product, status: 'active', publisherId: randomUUID(), priceToman: 1, galleryUrls: ['https://evil.example.org'] } }) + '\n```');
  for (const key of ['status', 'publisherId', 'priceToman', 'galleryUrls', 'language']) assert.equal(decoded.product[key], undefined, `untrusted ${key} excluded`);
  assert.match(decoded.product.descriptionFa, /^## معرفی/);
  assert.throws(() => parseProductAiResponse('not JSON'), /JSON/);
  assert.throws(() => parseProductAiResponse(JSON.stringify({ product: { ...product, seoTitle: '' } })), /seoTitle/);
  assert.throws(() => parseProductAiResponse(JSON.stringify({ product: { ...product, minPlayers: 5, maxPlayers: 2 } })), /maxPlayers/);
  assert.throws(() => parseProductAiResponse(JSON.stringify({ product: { ...product, minAge: -1 } })), /minAge/);
  assert.throws(() => parseProductAiResponse(JSON.stringify({ product: { ...product, slug: '../path' } })), /slug/);
  assert.doesNotMatch(parseProductAiResponse(JSON.stringify({ product: { ...product, descriptionFa: '<script>alert(1)</script><p>متن امن</p>' } })).product.descriptionFa, /script|alert/);

  const fixture = await createFixtureApp();
  const { app, fastify, token, jwt, temporary } = fixture;
  const inject = (route, payload, accessToken = token) => fastify.inject({ method: 'POST', url: `/api/v1/products/ai/${route}`, payload, headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {} });
  try {
    for (const route of ['research', 'parse', 'images']) {
      assert.equal((await inject(route, {}, null)).statusCode, 401);
      const publisher = jwt.sign({ sub: randomUUID(), roles: ['publisher'], permissions: ['products.create', 'products.update'] });
      assert.equal((await inject(route, {}, publisher)).statusCode, 403);
      const staff = jwt.sign({ sub: randomUUID(), roles: ['editor'], permissions: ['products.create'] });
      assert.equal((await inject(route, {}, staff)).statusCode, 403);
    }
    assert.equal((await inject('research', { gameName: 'Catan', sourceUrls: [] })).statusCode, 400);
    assert.equal((await inject('research', { gameName: 'Catan', sourceUrls: ['not-a-url'] })).statusCode, 400);
    assert.equal((await inject('images', { url: 'not-a-url' })).statusCode, 400);
    assert.equal((await inject('research', { gameName: 'Catan', sourceUrls: Array(6).fill('https://games.example.org/') })).statusCode, 400);
    const research = await inject('research', { gameName: 'Catan', sourceUrls: ['https://games.example.org/catan', 'https://blocked.example.org/'] });
    assert.equal(research.statusCode, 201);
    assert.match(research.json().data.prompt, /BEGIN_UNTRUSTED_SOURCES_JSON/);
    assert.match(research.json().data.prompt, /Build settlements/);
    assert.match(research.json().data.prompt, /descriptionFa/);
    assert.equal(research.json().data.sources[1].error.length > 0, true);
    const failed = await inject('research', { gameName: 'Catan', sourceUrls: ['https://blocked.example.org/'] });
    assert.equal(failed.json().data.prompt, '', 'never generate a source-free prompt');
    assert.equal((await inject('parse', { response: '{bad' })).statusCode, 400);
    assert.equal((await inject('parse', { response: JSON.stringify({ ...result, imageUrls: ['not-a-url'] }) })).statusCode, 400);
    assert.equal((await inject('parse', { response: 'x'.repeat(100001) })).statusCode, 400);
    const imported = await inject('parse', { response: JSON.stringify(result) });
    assert.equal(imported.statusCode, 201);
    assert.equal(imported.json().data.product.titleFa, product.titleFa);
    const superToken = jwt.sign({ sub: randomUUID(), roles: ['super_admin'], permissions: [] });
    assert.equal((await inject('parse', { response: JSON.stringify(result) }, superToken)).statusCode, 201);
    const converted = await inject('images', { url: result.imageUrls[0] });
    assert.equal(converted.statusCode, 201, converted.body);
    const stored = converted.json().data;
    assert.equal(stored.mime, 'image/avif');
    assert.match(stored.url, /\.avif$/);
    const bytes = fs.readFileSync(path.join(temporary, stored.path));
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.format, 'heif');
    assert.equal(metadata.compression, 'av1');
    assert.equal(metadata.width, 480);
    assert.equal(metadata.height, 320);
    assert.equal(metadata.exif, undefined, 'metadata stripped');
    const served = await fastify.inject({ method: 'GET', url: `/api/v1/uploads/${stored.path}` });
    assert.equal(served.statusCode, 200);
    assert.equal(served.headers['content-type'], 'image/avif');
    assert.deepEqual(served.rawPayload, bytes, 'image preview URL serves the converted file');
    assert.equal((await inject('images', { url: 'https://games.example.org/broken-image' })).statusCode, 400);
    assert.equal((await inject('images', { url: 'https://games.example.org/fake-svg' })).statusCode, 400);
    assert.equal((await inject('images', { url: 'https://blocked.example.org/image.png' })).statusCode, 400);
    console.log('PASS: admin-only HTTP routes; partial/failed research; Persian source extraction; JSON validation; sale-field isolation; SSRF/redirect/DNS/size checks; real AVIF conversion, storage and public serving.');
    if (process.argv.includes('--serve')) {
      await app.listen(4211, '127.0.0.1');
      console.log('Isolated UI fixture listening on http://127.0.0.1:4211 (no production data). Use any fixture login; JSON: /fixture-response');
      await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
    }
  } finally {
    await app.close();
    if (fixture.priorDir === undefined) delete process.env.UPLOAD_DIR; else process.env.UPLOAD_DIR = fixture.priorDir;
    if (fixture.priorPublicBase === undefined) delete process.env.UPLOAD_PUBLIC_BASE_URL; else process.env.UPLOAD_PUBLIC_BASE_URL = fixture.priorPublicBase;
    assert.equal(path.dirname(path.resolve(temporary)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temporary).startsWith('onito-product-ai-'));
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
