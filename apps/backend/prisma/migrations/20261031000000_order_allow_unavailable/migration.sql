-- Panel operators can create manual orders for products that are out of stock
-- or not yet released («به‌زودی»). Those orders are flagged so later stock moves
-- (receipt verification, installment collection, cancellation) skip a line whose
-- warehouse stock cannot cover it instead of failing the whole order.
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "allow_unavailable" BOOLEAN NOT NULL DEFAULT false;
