import assert from 'node:assert/strict';
import { get } from 'node:http';
import { startSeoPreview } from './lib/seo-preview-server.mjs';

const publisher = { id: '11111111-1111-4111-8111-111111111111', slug: 'test-publisher', nameFa: 'ناشر آزمایشی', nameEn: 'Publisher', status: 'active', descriptionFa: 'معرفی ناشر', logoUrl: '/placeholder-publisher.svg' };
const game = { id: '22222222-2222-4222-8222-222222222222', slug: 'test-game', titleFa: 'بازی نمونه', titleEn: 'Sample Game', publisherId: publisher.id, priceToman: 1000000, inStock: true, status: 'active', minPlayers: 2, maxPlayers: 4, minPlaytimeMin: 30, maxPlaytimeMin: 60, minAge: 10, rating: 4, reviewsCount: 1, coverUrl: 'https://api.onito.ir/api/v1/uploads/20261020-dd8ea60c93d6.webp', galleryUrls: [], descriptionFa: '# تجربه بازی\nتوضیح قابل مشاهده در HTML اولیه.', shortDescriptionFa: 'معرفی کوتاه و اختصاصی بازی نمونه برای انتخاب و خرید بازی رومیزی.', featuresFa: ['ویژگی بدون نیاز به کلیک'], contentsListFa: ['محتویات بدون نیاز به کلیک'], categoryNames: ['خانوادگی'], mechanismNames: ['مدیریت دست'], seoTitle: 'عنوان اختصاصی بازی نمونه', seoDescription: 'توضیح اختصاصی نتیجه جست‌وجوی بازی نمونه.' };
const second = { ...game, id: '33333333-3333-4333-8333-333333333333', slug: 'other-game', titleFa: 'محصول دسته دیگر', categoryNames: ['استراتژی'], rating: 0, reviewsCount: 0, productType: 'out_of_stock', inStock: false, priceToman: 765432, originalPriceToman: 986543 };
const persianGame = { ...second, id: '66666666-6666-4666-8666-666666666666', slug: 'بازی-فارسی', titleFa: 'بازی با آدرس فارسی', categoryNames: ['استراتژی'] };
const campaign = { id: '44444444-4444-4444-8444-444444444444', slug: 'test-campaign', titleFa: 'کمپین نمونه', titleEn: 'Campaign', summaryFa: 'معرفی کمپین نمونه', storyFa: 'داستان کمپین', status: 'active', vendorId: publisher.id, vendor: publisher, game: { ...game, id: '55555555-5555-4555-8555-555555555555', slug: 'preorder-game', priceToman: 500000 }, basePriceToman: 500000, goalToman: 10000000, raisedToman: 1000000, startDate: '2026-01-01', endDate: '2027-12-01', tiers: [], updates: [], faqs: [] };
const posts = Array.from({ length: 14 }, (_, i) => ({ slug: `article-${i + 1}`, titleFa: `مقاله ${i + 1}`, bodyFa: '# راهنمای خرید\nمتن کامل مقاله منتشرشده.', publishedAt: '2026-10-20T00:00:00Z' }));
const pages = [{ slug: 'about-us', titleFa: 'درباره اونیتو', bodyFa: '# معرفی\nمتن صفحه منتشرشده.', updatedAt: '2026-10-20T00:00:00Z' }];
posts[13] = { ...posts[13], slug: 'مقاله-فارسی' };
pages.push({ ...pages[0], slug: 'راهنمای-خرید', titleFa: 'راهنمای خرید' });
const review = { id: 'review-one', productId: game.id, body: 'نظر تأییدشده در HTML اولیه', titleFa: 'نظر خریدار', rating: 4, pros: [], cons: [], status: 'approved', author: { id: 'reader', name: 'خواننده', isStaff: false }, comments: [], commentsCount: 0, helpfulCount: 0, createdAt: '2026-10-20T00:00:00Z' };
const summary = { productId: game.id, averageRating: 4, reviewsCount: 1, verifiedCount: 0, breakdown: [0, 0, 0, 1, 0] };
function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  const requestUrl = new URL(req.url, 'http://localhost');
  const path = requestUrl.pathname;
  let data;
  if (path === '/api/v1/storefront-maintenance/access') data = { enabled: false, allowed: true };
  else if (path === '/api/v1/catalog/products') data = [game, second, persianGame];
  else if (path === '/api/v1/catalog/publishers') data = [publisher];
  else if (path === '/api/v1/catalog/campaigns') data = [campaign,
    { ...campaign, id: 'campaign-null-fields', slug: 'campaign-null-fields', productionTimelineFa: null, storyFa: null, summaryFa: null, risksFa: null, tiers: [{ id: 'tier-no-includes', titleFa: 'بستهٔ پایه', priceToman: 500000, includes: null }] },
    { ...campaign, id: 'campaign-with-timeline', slug: 'campaign-with-timeline', productionTimelineFa: [{ month: 'آذر', title: 'آغاز تولید', desc: 'چاپ و آماده‌سازی بازی', done: false }] },
  ];
  else if (path === '/api/v1/catalog/posts') data = posts;
  else if (path === '/api/v1/catalog/pages') data = pages;
  else if (path.startsWith('/api/v1/catalog/products/')) {
    const slug = decodeURIComponent(path.split('/').at(-1));
    if (slug === 'server-error') { res.writeHead(503); res.end(JSON.stringify({ success: false, message: 'Temporary outage' })); return; }
    data = [game, second, persianGame, { ...campaign.game, preorderCampaign: { id: campaign.id, slug: campaign.slug } }].find(item => item.slug === slug || item.id === slug || (slug === 'old-game' && item.id === game.id));
  } else if (path.startsWith('/api/v1/catalog/posts/')) data = posts.find(post => post.slug === decodeURIComponent(path.split('/').at(-1)));
  else if (path.startsWith('/api/v1/catalog/pages/')) data = pages.find(page => page.slug === decodeURIComponent(path.split('/').at(-1)));
  else if (path === '/api/v1/reviews/summary') data = requestUrl.searchParams.get('productId') === game.id ? summary : { productId: requestUrl.searchParams.get('productId'), averageRating: 0, reviewsCount: 0, verifiedCount: 0, breakdown: [0, 0, 0, 0, 0] };
  else if (path === '/api/v1/reviews') data = requestUrl.searchParams.get('productId') === game.id ? { data: [review], total: 1, totalPages: 1 } : { data: [], total: 0, totalPages: 1 };
  else if (path === '/api/v1/payment-plans') data = [];
  if (data === undefined) { res.writeHead(404); res.end(JSON.stringify({ success: false, message: 'Not found' })); }
  else res.end(JSON.stringify({ success: true, data }));
}

const preview = await startSeoPreview(handler);
const { origin } = preview;
const html = async path => { const response = await fetch(origin + path); assert.equal(response.status, 200, path); return response.text(); };
const body = source => source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
const schemas = source => [...source.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
try {
  const product = await html('/shop/test-game');
  const rendered = body(product);
  for (const text of ['بازی نمونه', 'توضیح قابل مشاهده در HTML اولیه.', 'ویژگی بدون نیاز به کلیک', 'محتویات بدون نیاز به کلیک', review.body]) assert.ok(rendered.includes(text), `missing initial HTML: ${text}`);
  assert.match(product, /<title>عنوان اختصاصی بازی نمونه<\/title>/);
  assert.match(product, /<link rel="canonical" href="https:\/\/onito.ir\/shop\/test-game"/);
  assert.match(product, /<meta property="og:image" content="https:\/\/api.onito.ir\/api\/v1\/uploads\/20261020-dd8ea60c93d6.webp"/);
  assert.equal((rendered.match(/<h1\b/g) || []).length, 1);
  assert.match(rendered, /srcSet="[^"]*\/_next\/image/);
  assert.match(rendered, /aria-label="مسیر صفحه"/);
  const schema = schemas(product).find(item => item['@type'] === 'Product');
  assert.equal(schema.offers.price, 10000000);
  assert.equal(schema.offers.priceCurrency, 'IRR');
  assert.equal(schema.offers.url, 'https://onito.ir/shop/test-game');
  assert.equal(schema.aggregateRating.bestRating, 5);
  assert.equal(schema.aggregateRating.reviewCount, 1);
  assert.equal(schema.offers.priceValidUntil, undefined);
  assert.ok(schemas(product).some(item => item['@type'] === 'BreadcrumbList'));
  console.log('PASS: initial product HTML, inactive tabs, approved reviews, metadata, canonical, image variants and schemas');

  const soldOutPage = await html('/shop/other-game');
  const soldOut = schemas(soldOutPage).find(item => item['@type'] === 'Product');
  assert.equal(soldOut.aggregateRating, undefined);
  assert.equal(soldOut.offers.availability, 'https://schema.org/OutOfStock');
  assert.ok(rendered.includes(game.priceToman.toLocaleString('fa-IR')), 'available game displays its price');
  for (const [path, source] of [
    ['/shop/other-game', soldOutPage],
    ['/', await html('/')],
    ['/shop', await html('/shop')],
    ['/vendors/test-publisher', await html('/vendors/test-publisher')],
  ]) {
    const visibleHtml = body(source);
    assert.ok(visibleHtml.includes(second.titleFa) && visibleHtml.includes('ناموجود'), `${path} displays the sold-out game and its status`);
    for (const price of [second.priceToman, second.originalPriceToman]) {
      assert.ok(!visibleHtml.includes(price.toLocaleString('fa-IR')), `${path} hides the sold-out game's price`);
    }
  }
  console.log('PASS: sold-out games show availability instead of current and original prices');
  const preorder = await html('/kickstarter/test-campaign');
  const preorderBody = body(preorder);
  for (const text of [campaign.titleFa, campaign.storyFa, 'افزودن پیش‌خرید به سبد']) {
    assert.ok(preorderBody.includes(text), `missing campaign HTML: ${text}`);
  }
  assert.ok(!preorder.includes('NEXT_HTTP_ERROR_FALLBACK'), 'campaign must render without an error boundary');
  const nullableCampaign = body(await html('/kickstarter/campaign-null-fields'));
  assert.ok(nullableCampaign.includes('بستهٔ پایه') && nullableCampaign.includes('افزودن پیش‌خرید به سبد'), 'nullable campaign fields must not crash purchase options');
  const timelineCampaign = body(await html('/kickstarter/campaign-with-timeline'));
  assert.ok(timelineCampaign.includes('آغاز تولید') && timelineCampaign.includes('چاپ و آماده‌سازی بازی'), 'existing timeline content must remain visible');
  console.log('PASS: campaign detail with omitted/null timeline, nullable copy, tier without includes and populated production timeline');
  assert.match(preorder, /<title>عنوان اختصاصی بازی نمونه<\/title>/);
  assert.equal(schemas(preorder).find(item => item['@type'] === 'Product').offers.availability, 'https://schema.org/PreOrder');
  assert.equal(schemas(preorder).find(item => item['@type'] === 'Product').aggregateRating, undefined);
  for (const path of ['/', '/shop', '/kickstarter', '/vendors', '/vendors/test-publisher']) {
    const source = body(await html(path));
    assert.ok((source.match(/<a\b[^>]*href=/g) || []).length > 5, path);
    assert.equal((source.match(/<h1\b/g) || []).length, 1, `${path} has a primary heading`);
  }
  const shop = body(await html('/shop'));
  assert.match(shop, /href="\/shop\/test-game"/);
  assert.match(shop, /href="\/kickstarter\/test-campaign"/);
  console.log('PASS: crawlable product/campaign links and primary headings across public catalog pages');

  for (const [path, destination] of [['/sitemap_index.xml', '/sitemap.xml'], ['/games', '/shop'], ['/games/old-game', '/shop/test-game'], ['/shop/old-game', '/shop/test-game'], [`/shop/${game.id}`, '/shop/test-game'], ['/shop/preorder-game', '/kickstarter/test-campaign'], [`/shop/${campaign.game.id}`, '/kickstarter/test-campaign']]) {
    const response = await fetch(origin + path, { redirect: 'manual' });
    assert.equal(response.status, 308, path);
    assert.equal(response.headers.get('location'), destination, path);
  }
  const www = await new Promise((done, reject) => get(origin + '/shop?view=all', { headers: { host: 'www.onito.ir' } }, response => { response.resume(); done(response); }).on('error', reject));
  assert.equal(www.statusCode, 308); assert.equal(www.headers.location, 'https://onito.ir/shop?view=all');
  for (const path of ['/shop/missing', '/kickstarter/missing', '/vendors/missing', '/blog/draft', '/missing-page', '/categories/missing', '/blog?page=999']) assert.equal((await fetch(origin + path)).status, 404, path);
  assert.equal((await fetch(origin + '/shop/server-error')).status, 500);
  console.log('PASS: direct permanent redirects, missing resources return 404, upstream outage remains a server error');

  const category = body(await html('/categories/' + encodeURIComponent('خانوادگی')));
  assert.ok(category.includes(game.titleFa)); assert.ok(!category.includes(second.titleFa));
  assert.ok(body(await html('/about-us')).includes(pages[0].bodyFa.split('\n')[1]));
  assert.ok(body(await html('/blog/article-1')).includes('متن کامل مقاله منتشرشده.'));
  for (const [prefix, slug] of [['/shop/', persianGame.slug], ['/blog/', 'مقاله-فارسی'], ['/', 'راهنمای-خرید']]) {
    const response = await fetch(origin + prefix + encodeURIComponent(slug), { redirect: 'manual' });
    assert.equal(response.status, 200, `Persian slug ${prefix + slug} must render without a redirect loop`);
  }
  assert.match(await html('/blog?page=2'), /canonical" href="https:\/\/onito.ir\/blog\?page=2/);
  const sitemap = await (await fetch(origin + '/sitemap.xml')).text();
  for (const path of ['/blog/article-1', '/about-us']) assert.ok(sitemap.includes('https://onito.ir' + path), path);
  assert.ok(!sitemap.includes(`/categories/${encodeURIComponent('خانوادگی')}`), 'categories with a single game are excluded from the sitemap');
  assert.ok(!sitemap.includes('/games/') && !sitemap.includes('/old-game'));
  const image = await fetch(origin + '/opengraph-image');
  assert.equal(image.status, 200); assert.match(image.headers.get('content-type'), /image\/png/);
  console.log('PASS: category filtering, published content, pagination canonicals, expanded sitemap and social preview image');
} catch (error) { console.error(preview.logs()); throw error; }
finally { await preview.close(); }
