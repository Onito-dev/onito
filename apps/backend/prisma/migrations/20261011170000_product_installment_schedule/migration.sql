-- Per-product installment schedule («زمان‌بندی اقساط»): the Jalaali start date
-- from which a buyer's monthly installments begin, and the spacing (in Jalaali
-- months) between them. NULL start = the previous default (30-day steps).
ALTER TABLE "products" ADD COLUMN "installment_start_at" TIMESTAMPTZ,
ADD COLUMN "installment_interval_months" INTEGER NOT NULL DEFAULT 1;
