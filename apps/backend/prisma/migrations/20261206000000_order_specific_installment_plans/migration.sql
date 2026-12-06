ALTER TABLE "payment_plans"
  ADD COLUMN "is_order_specific" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "advance_percent" INTEGER,
  ADD COLUMN "interval_months" INTEGER;
