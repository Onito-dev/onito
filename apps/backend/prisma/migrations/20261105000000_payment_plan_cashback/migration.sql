ALTER TABLE "payment_plans" ADD COLUMN "cashback_enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "order_items" ADD COLUMN "cashback_enabled" BOOLEAN NOT NULL DEFAULT true;
