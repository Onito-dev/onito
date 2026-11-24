ALTER TABLE "reward_medals" ADD COLUMN "site_managed" BOOLEAN NOT NULL DEFAULT false;

-- Seed the badge only when the catalogue identifies a single Bamboo Games publisher.
WITH bamboo AS (
  SELECT id FROM publishers
  WHERE EXISTS (
    SELECT 1 FROM unnest(ARRAY[slug, name_fa, name_en]) AS names(name)
    WHERE regexp_replace(lower(name), '[^a-zآ-ی]+', '', 'g') IN ('bamboogames', 'بامبوگیمز', 'بامبوگيمز')
  )
)
INSERT INTO reward_medals (id, publisher_id, title, description, criteria, active, site_managed, updated_at)
SELECT '562db1b8-0cc5-4a70-97be-18be2ddd974f', id, 'اولین خرید بازی بامبو گیمز',
       'با اولین سفارش پرداخت‌شدهٔ یکی از بازی‌های بامبو گیمز از فروشگاه اونیتو، این نشان را دریافت می‌کنی.', '[{"kind":"order","target":1}]', true, true, CURRENT_TIMESTAMP
FROM bamboo
WHERE (SELECT count(*) FROM bamboo) = 1
ON CONFLICT (id) DO NOTHING;
