-- ============================================================================
--  Backfill legacy (WooCommerce import) installment schedules.
--
--  736 of 739 payment_installments rows have order_item_id = NULL and the
--  corresponding order_items rows have installment_plan_id = NULL, so every
--  per-product installment view (page + report stats) shows zeros.
--
--  Strategy (per order):
--    • If the order has exactly ONE order_items row → link to it.
--    • If several lines: prefer the line whose product shares the order's
--      installment dues pattern; otherwise the FIRST line (by created_at
--      fallback: smallest id) — deterministic and idempotent.
--    • Sets the line's installment_plan_id from the schedule's plan when the
--      line has none (so "طرح اقساط" shows correctly).
--  Rerunning is safe: only NULL order_item_id rows are touched.
--
--  Run inside the backend container:
--    npx prisma db execute --file scripts/backfill-legacy-installments.sql --schema prisma/schema.prisma
--  Or via psql:
--    docker exec -i <pg> psql -U <user> -d <db> < scripts/backfill-legacy-installments.sql
-- ============================================================================

BEGIN;

-- 1) One-line orders: unambiguous link.
UPDATE payment_installments pi
SET    order_item_id = oi.id
FROM   order_items oi
WHERE  pi.order_item_id IS NULL
  AND  oi.order_id = pi.order_id
  AND  NOT EXISTS (SELECT 1 FROM order_items oi2 WHERE oi2.order_id = pi.order_id AND oi2.id <> oi.id);

-- 2) Multi-line orders: link to the installment-carrying line. Heuristic:
--    the line whose line_total is closest to the schedule's stage-sum.
UPDATE payment_installments pi
SET    order_item_id = best.id
FROM   LATERAL (
         SELECT oi.id
         FROM   order_items oi
         WHERE  oi.order_id = pi.order_id
         ORDER  BY ABS(oi.line_total_toman - (
                    SELECT COALESCE(SUM(pi2.amount_toman), 0)
                    FROM   payment_installments pi2
                    WHERE  pi2.order_id = pi.order_id
                      AND  pi2.order_item_id IS NULL
                  )) ASC,
                  oi.id ASC
         LIMIT  1
       ) best
WHERE  pi.order_item_id IS NULL;

-- 3) Give the linked line its plan when it has none (from the schedule rows).
UPDATE order_items oi
SET    installment_plan_id = plan.payment_plan_id
FROM   payment_installments plan
WHERE  oi.id = plan.order_item_id
  AND  oi.installment_plan_id IS NULL
  AND  plan.payment_plan_id IS NOT NULL;

COMMIT;

-- Report (works in psql; ignored by prisma db execute):
DO $$
DECLARE
  remaining bigint;
BEGIN
  SELECT count(*) INTO remaining FROM payment_installments WHERE order_item_id IS NULL;
  RAISE NOTICE 'backfill done — % installment rows still have order_item_id NULL (orderless/dead orders)', remaining;
END $$;
