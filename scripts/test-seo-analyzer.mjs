import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeCategorySeo,
  analyzeMetaSeo,
  analyzeProductSeo,
  buildSeoPrompt,
  parseSeoSuggestions,
  productSeoPreview,
  seoMetaDescription,
  seoMetaTitle,
  seoScore,
} from "../packages/shared-types/src/seo.ts";

const longBody = "این بازی یک تجربه استراتژیک برای دو تا چهار بازیکن است. ".repeat(20);

test("a legacy label is never used as the meta description", () => {
  const product = {
    titleFa: "کراونفل",
    seoTitle: "خرید بازی Crownfell",
    seoDescription: "تولید هیمرو گیمز",
    shortDescriptionFa: "بازی انتزاعی و نبردی استراتژیک با نیروهایی متنوع و آیین‌هایی خونین",
  };
  assert.equal(seoMetaTitle(product), "خرید کراونفل | اونیتو");
  assert.match(seoMetaDescription(product), /بازی انتزاعی/);
  assert.doesNotMatch(seoMetaDescription(product), /تولید هیمرو/);
});

test("a useful explicit description wins over the summary", () => {
  const description = "کراونفل یک بازی استراتژیک دونفره با نیروهای نامتقارن و آیین‌های خونین است که برای بازیکنان حرفه‌ای طراحی شده است.";
  const product = { titleFa: "کراونفل", seoDescription: description, shortDescriptionFa: "خلاصه کوتاه" };
  assert.equal(seoMetaDescription(product), description);
});

test("short metadata is replaced and reported", () => {
  const product = {
    titleFa: "تیلتوم", slug: "tiletum", status: "active", priceToman: 1000,
    seoTitle: "خرید تیلتوم",
    seoDescription: "توضیح کوتاه",
    shortDescriptionFa: "بازی رومیزی تیلتوم درباره مدیریت تاس و استراتژی رنسانس است.",
    coverUrl: "https://example.com/cover.avif",
  };
  const issues = analyzeMetaSeo(product);
  assert.ok(issues.some(issue => issue.code === "seo-title-short"));
  assert.ok(issues.some(issue => issue.code === "seo-description-short"));
  assert.match(productSeoPreview(product).title, /تیلتوم/);
});

test("duplicate descriptions across products are reported", () => {
  const description = "محصول وارداتی از فروشگاه قبلی — صرفاً برای حفظ تاریخچه سفارش‌ها.";
  const catalog = [
    { id: "1", slug: "ra", titleFa: "رع", seoDescription: description },
    { id: "2", slug: "wp-3442", titleFa: "تاج پادشاهی کهن", seoDescription: description },
  ];
  const issues = analyzeMetaSeo(catalog[1], catalog);
  assert.ok(issues.some(issue => issue.code === "duplicate-description"));
  assert.ok(issues.some(issue => issue.code === "seo-description-placeholder"));
});

test("noindex products stop being asked for marketing metadata", () => {
  const issues = analyzeProductSeo({ titleFa: "رع", status: "active", robots: "noindex, follow" });
  assert.deepEqual(issues.map(issue => issue.code), ["noindex"]);
  assert.equal(seoScore(issues), 98);
});

test("thin categories are identified", () => {
  const products = [
    { slug: "a", categories: ["خانوادگی"] },
    { slug: "b", categories: ["خانوادگی", "کارتی"] },
    { slug: "c", categories: ["کارتی"] },
    { slug: "d", categories: ["کارتی"] },
  ];
  const audit = analyzeCategorySeo(products);
  assert.equal(audit.find(category => category.name === "خانوادگی")?.count, 2);
  assert.equal(audit.find(category => category.name === "خانوادگی")?.thin, true);
  assert.equal(audit.find(category => category.name === "کارتی")?.thin, false);
});

test("active products with a thin body are flagged", () => {
  const product = {
    titleFa: "بازی", slug: "game", status: "active", priceToman: 100,
    seoTitle: "خرید بازی رومیزی نمونه | اونیتو",
    seoDescription: "یک توضیح کامل و طبیعی درباره این بازی رومیزی برای نتیجه جست‌وجو که بیش از هفتاد کاراکتر دارد.",
    shortDescriptionFa: "خلاصه‌ای از بازی برای مخاطب.",
    coverUrl: "https://example.com/cover.avif",
    descriptionFa: "متن بسیار کوتاه",
    featuresFa: ["ویژگی"],
    contentsListFa: ["محتوا"],
    categories: ["خانوادگی"],
    mechanisms: ["مدیریت دست"],
    minPlayers: 2, maxPlayers: 4, minPlaytimeMin: 30, maxPlaytimeMin: 60,
  };
  const issues = analyzeProductSeo(product);
  assert.ok(issues.some(issue => issue.code === "body-thin"));
  assert.ok(seoScore(issues) < 100);
});

test("full body content is not flagged as thin", () => {
  const product = {
    titleFa: "بازی", slug: "game", status: "active", priceToman: 100,
    seoTitle: "خرید بازی رومیزی نمونه | اونیتو",
    seoDescription: "یک توضیح کامل و طبیعی درباره این بازی رومیزی برای نتیجه جست‌وجو که بیش از هفتاد کاراکتر دارد.",
    shortDescriptionFa: "خلاصه‌ای از بازی برای مخاطب.",
    coverUrl: "https://example.com/cover.avif",
    descriptionFa: longBody,
    featuresFa: ["ویژگی"],
    contentsListFa: ["محتوا"],
    categories: ["خانوادگی"],
    mechanisms: ["مدیریت دست"],
    minPlayers: 2, maxPlayers: 4, minPlaytimeMin: 30, maxPlaytimeMin: 60,
  };
  const issues = analyzeProductSeo(product);
  assert.ok(!issues.some(issue => issue.code === "body-thin"));
});

const suggestionTitle = "خرید بازی کراونفل برای دو تا چهار بازیکن";
const suggestionDescription = "کراونفل یک بازی استراتژیک دونفره با نیروهای نامتقارن و آیین‌های خونین است که برای بازیکنان حرفه‌ای طراحی شده است.";

test("the manual prompt carries product facts and asks for JSON", () => {
  const prompt = buildSeoPrompt({
    product: {
      titleFa: "کراونفل", titleEn: "Crownfell", categories: ["استراتژیک"],
      shortDescriptionFa: "بازی استراتژیک دونفره",
      descriptionFa: longBody,
    },
    current: { title: "خرید کراونفل | اونیتو", description: "توضیح فعلی" },
    issues: [{ title: "توضیح متا تکراری است" }],
  });
  assert.match(prompt, /کراونفل/);
  assert.match(prompt, /Crownfell/);
  assert.match(prompt, /BEGIN_PRODUCT_DATA_JSON/);
  assert.match(prompt, /"suggestions"/);
  assert.match(prompt, /فقط یک شیء JSON/);
});

test("a fenced JSON response can be parsed and applied", () => {
  const raw = `پاسخ:\n\`\`\`json\n${JSON.stringify({
    suggestions: [
      { title: suggestionTitle, description: suggestionDescription, reason: "تمرکز روی مخاطب" },
      { title: "خرید کراونفل برای بازیکنان حرفه‌ای", description: "این نسخه برای گروه‌های خانوادگی طراحی شده و قواعد ساده‌تری دارد؛ برای شروع سریع و بازی‌های کوتاه مناسب است.", reason: "تمرکز روی تجربه خانوادگی" },
    ],
  })}\n\`\`\``;
  const result = parseSeoSuggestions(raw);
  assert.equal(result.suggestions.length, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.suggestions[0].title, suggestionTitle);
});

test("a raw array or single object is also accepted", () => {
  const array = parseSeoSuggestions(JSON.stringify([{ title: suggestionTitle, description: suggestionDescription }]));
  assert.equal(array.suggestions.length, 1);
  const single = parseSeoSuggestions(JSON.stringify({ seoTitle: suggestionTitle, seoDescription: suggestionDescription }));
  assert.equal(single.suggestions.length, 1);
});

test("invalid or short AI responses are rejected without a partial save", () => {
  assert.throws(() => parseSeoSuggestions("پاسخ بدون JSON"), /JSON/);
  assert.throws(
    () => parseSeoSuggestions(JSON.stringify({ suggestions: [{ title: "کوتاه", description: "کوتاه" }] })),
    /پیشنهاد معتبر/,
  );
  const result = parseSeoSuggestions(JSON.stringify({
    suggestions: [
      { title: suggestionTitle, description: suggestionDescription },
      { title: suggestionTitle, description: suggestionDescription },
    ],
  }));
  assert.equal(result.suggestions.length, 1);
  assert.equal(result.skipped, 1);
});
