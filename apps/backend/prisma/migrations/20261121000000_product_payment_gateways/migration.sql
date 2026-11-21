ALTER TABLE "products"
  ADD COLUMN "torob_pay_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "torob_pay_fee_percent" DOUBLE PRECISION CHECK ("torob_pay_fee_percent" BETWEEN 0 AND 100),
  ADD COLUMN "digipay_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "digipay_fee_percent" DOUBLE PRECISION CHECK ("digipay_fee_percent" BETWEEN 0 AND 100);

ALTER TABLE "order_items" ADD COLUMN "gateway_fee_toman" BIGINT;
