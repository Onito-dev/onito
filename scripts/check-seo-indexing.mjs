/** HTTP acceptance checks against the production build, without a real database. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { randomInt } from 'node:crypto';

let failCatalog = false;
let requests = 0;
const fixture = createServer((req, res) => {
  requests++;
  res.setHeader('Content-Type', 'application/json');
  if (failCatalog) {
    res.writeHead(503);
    res.end(JSON.stringify({ success: false, message: 'Catalog unavailable' }));
    return;
  }
  const catalogs = {
    '/api/v1/catalog/products': [
      { slug: 'test-game', updatedAt: '2026-10-20T00:00:00Z' },
      { slug: 'test-game' },
      { slug: 'بازی آزمایشی', updatedAt: 'invalid-date' },
      { slug: ' ' },
    ],
    '/api/v1/catalog/publishers': [{ slug: 'test-publisher' }],
    '/api/v1/catalog/campaigns': [{ slug: 'test-campaign' }],
  };
  res.end(JSON.stringify({ success: true, data: catalogs[req.url] ?? [] }));
});
fixture.listen(0, '127.0.0.1');
await once(fixture, 'listening');
const backendPort = fixture.address().port;
let child;
let output = '';

async function start(indexable = true) {
  // Windows can allocate port 0 from ranges containing browser-reserved ports.
  let port;
  for (let attempt = 0; attempt < 10; attempt++) {
    const reservation = createServer();
    const candidate = randomInt(20000, 50000);
    reservation.listen(candidate, '127.0.0.1');
    try {
      await once(reservation, 'listening');
      await new Promise((done) => reservation.close(done));
      port = candidate;
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  if (port == null) throw new Error('Unable to reserve a local Next.js test port');
  output = '';
  child = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: {
      ...process.env,
      BACKEND_URL: `http://127.0.0.1:${backendPort}`,
      MONITOR_URL: `http://127.0.0.1:${backendPort}`,
      MONITOR_AUTH_TOKEN: 'seo-preview-fixture',
      SITE_URL: 'https://onito.ir',
      SITE_INDEXABLE: String(indexable),
      NEXT_TELEMETRY_DISABLED: '1',
    },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => { output = (output + chunk).slice(-6000); });
  }
  const base = `http://127.0.0.1:${port}`;
  for (let tries = 0; tries < 100; tries++) {
    if (child.exitCode != null) throw new Error(`Next.js exited: ${output}`);
    try {
      await fetch(base, { signal: AbortSignal.timeout(1000) });
      return base;
    } catch {
      await new Promise((done) => setTimeout(done, 100));
    }
  }
  throw new Error(`Next.js did not start: ${output}`);
}

async function stop() {
  if (!child || child.exitCode != null) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
  child = undefined;
}

try {
  let base = await start();
  let response = await fetch(`${base}/robots.txt`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/plain/);
  let robots = await response.text();
  assert.match(robots, /^Allow: \/$/m);
  assert.doesNotMatch(robots, /^Disallow: \/api\/$/m, 'catalog APIs are still required to render public pages');
  assert.match(robots, /^Sitemap: https:\/\/onito\.ir\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /Disallow: \/(?:profile|checkout|orders)/);

  const api = await fetch(`${base}/api/games`);
  assert.equal(api.status, 200);
  assert.equal(api.headers.get('x-robots-tag'), 'noindex, nofollow');

  response = await fetch(`${base}/sitemap.xml`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /xml/);
  const sitemap = await response.text();
  const locations = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(new Set(locations), new Set([
    'https://onito.ir/', 'https://onito.ir/shop', 'https://onito.ir/kickstarter', 'https://onito.ir/vendors',
    'https://onito.ir/shop/test-game', `https://onito.ir/shop/${encodeURIComponent('بازی آزمایشی')}`,
    'https://onito.ir/vendors/test-publisher', 'https://onito.ir/kickstarter/test-campaign',
  ]));
  assert.equal(locations.length, 8, 'duplicate and empty slugs must be excluded');
  assert.match(sitemap, /2026-10-20T00:00:00\.000Z/);
  assert.doesNotMatch(sitemap, /Invalid Date|\/games\/|\/profile|\/checkout|\/api\//);
  console.log('PASS: public sitemap URLs, Persian slugs, deduplication, dates and crawlable noindex APIs');

  for (const route of ['/profile', '/checkout', '/orders', '/orders/test-order', '/admin']) {
    const html = await (await fetch(`${base}${route}`)).text();
    assert.match(html, /<meta name="robots" content="noindex, nofollow"\s*\/>/, route);
  }
  const home = await (await fetch(base)).text();
  assert.doesNotMatch(home, /<meta name="robots" content="noindex/, 'production homepage must remain indexable');
  console.log('PASS: private pages and order details are noindex; production homepage is indexable');
  await stop();

  base = await start(false);
  const before = requests;
  robots = await (await fetch(`${base}/robots.txt`)).text();
  assert.match(robots, /^Disallow: \/$/m);
  assert.doesNotMatch(robots, /Sitemap:/);
  const preview = await (await fetch(`${base}/sitemap.xml`)).text();
  assert.doesNotMatch(preview, /<loc>/);
  assert.equal(requests, before, 'preview sitemap must not query the catalog');
  console.log('PASS: preview robots and sitemap opt out without fetching catalog data');
  await stop();

  failCatalog = true;
  base = await start();
  response = await fetch(`${base}/sitemap.xml`);
  assert.equal(response.status, 500, 'catalog outage must not silently publish an empty successful sitemap');
  console.log('PASS: upstream outage returns a failure instead of dropping product URLs');
} finally {
  await stop();
  fixture.closeAllConnections();
  await new Promise((done) => fixture.close(done));
}
