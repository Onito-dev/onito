-- Add the optional per-installment flat fee to payment plans.
-- (Column already exists locally via `prisma db push`; this migration makes
-- the history match the schema for fresh deployments.)
ALTER TABLE "payment_plans" ADD COLUMN "fixed_fee_toman" BIGINT;
