-- Coupon ownership + spending scopes + per-buyer usage.
--
-- Three gaps closed here, all additive:
--
-- 1. `publisher_id` — a coupon now either belongs to ONE publisher (usable only
--    on that publisher's products/campaigns, created from the publisher panel)
--    or is PUBLIC (`NULL`, admin-created, usable on anyone's lines). RESTRICT on
--    the FK so a publisher that already issued coupons cannot be hard-deleted
--    out from under them; the publisher service deactivates such publishers
--    instead of deleting them.
-- 2. `applies_to` — which cart lines the code may discount. Every item line
--    carries the `product` tag, campaign (pre-order) lines add `preorder`, and
--    lines paid through an installment plan add `installment`. Existing rows get
--    all three, i.e. the previous behaviour (a code usable on any line).
-- 3. `coupon_redemptions` — one row per successful application. `usage_count`
--    remains the GLOBAL counter; these rows are what `per_customer_limit` is
--    counted from, so a code can be unlimited overall and still capped per
--    buyer (e.g. `usage_limit = NULL`, `per_customer_limit = 1`).
--
-- Existing coupons keep working untouched: they become public (publisher_id
-- NULL), unlimited per buyer (per_customer_limit NULL) and valid on every line.
ALTER TABLE "coupons" ADD COLUMN "publisher_id" UUID;
ALTER TABLE "coupons" ADD COLUMN "per_customer_limit" INTEGER;
ALTER TABLE "coupons" ADD COLUMN "applies_to" JSONB NOT NULL DEFAULT '["product", "preorder", "installment"]';

CREATE INDEX "coupons_publisher_id_idx" ON "coupons"("publisher_id");

ALTER TABLE "coupons" ADD CONSTRAINT "coupons_publisher_id_fkey"
  FOREIGN KEY ("publisher_id") REFERENCES "publishers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "coupon_redemptions" (
  "id" UUID NOT NULL,
  "coupon_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "order_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "coupon_redemptions_coupon_id_customer_id_idx"
  ON "coupon_redemptions"("coupon_id", "customer_id");
CREATE INDEX "coupon_redemptions_customer_id_idx"
  ON "coupon_redemptions"("customer_id");

ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey"
  FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
