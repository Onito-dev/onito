-- Per-product cashback (کش‌بک اختصاصی هر محصول).
--
-- 1. `products.cashback_percent` — the product's own cashback rate. NULL keeps
--    the old behaviour (the global `cashback` policy rate applies); 0 means this
--    product earns nothing. 0–100 is enforced by the API schemas.
-- 2. `campaigns.cashback_percent` — a MIRROR of the linked product's value, the
--    same way `base_price_toman` mirrors the product price: a campaign and its
--    product are one thing, so the pre-order page must advertise exactly the
--    rate the product's orders earn. It is written by the products/campaigns
--    services, never taken from a request body.
-- 3. `order_items.cashback_percent` — the effective rate at CHECKOUT. Cashback
--    is granted when a payment is later approved, and an admin editing the
--    product in between must not change what the order promised. NULL on
--    existing rows → the then-current policy rate applies at grant time.
--
-- All three are additive and nullable: existing rows keep working exactly as
-- before (the global policy rate) until a product is given its own rate.
ALTER TABLE "products" ADD COLUMN "cashback_percent" INTEGER;
ALTER TABLE "campaigns" ADD COLUMN "cashback_percent" INTEGER;
ALTER TABLE "order_items" ADD COLUMN "cashback_percent" INTEGER;

-- Seed the mirror for campaigns that already exist.
UPDATE "campaigns" c
SET "cashback_percent" = p."cashback_percent"
FROM "products" p
WHERE c."product_id" = p."id";
