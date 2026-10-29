-- Keep imported payment shells as source records, while counting their purchase
-- once and attaching the original amounts/payments as installments of that order.
BEGIN;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS parent_order_id UUID;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_parent_order_id_fkey' AND conrelid = 'orders'::regclass) THEN
    ALTER TABLE orders ADD CONSTRAINT orders_parent_order_id_fkey
      FOREIGN KEY (parent_order_id) REFERENCES orders(id) ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS orders_parent_order_id_idx ON orders(parent_order_id);
LOCK TABLE orders, order_items, payment_installments, payments IN SHARE ROW EXCLUSIVE MODE;

-- Only exact imported installment labels, a matching customer, one purchase
-- line, a complete sequence and matching invoice sums constitute repair proof.
-- Ambiguous/edited histories stay untouched for a separate review.
CREATE TEMP TABLE legacy_installment_candidates ON COMMIT DROP AS
SELECT child.id AS child_id, parent.id AS parent_id,
  (regexp_match(item.title_fa, '^Installment #([0-9]+) for Order #([0-9]+)$'))[1]::integer AS stage,
  child.final_payable_toman AS amount, child.created_at,
  parent.final_payable_toman AS deposit, parent_item.id AS order_item_id,
  parent_item.line_total_toman AS invoice,
  parent.wp_order_id AS parent_wp_id
FROM orders child
JOIN order_items item ON item.order_id = child.id
JOIN products product ON product.id = item.product_id
JOIN orders parent ON parent.wp_order_id =
  (regexp_match(item.title_fa, '^Installment #([0-9]+) for Order #([0-9]+)$'))[2]::bigint
JOIN order_items parent_item ON parent_item.order_id = parent.id
WHERE child.wp_order_id IS NOT NULL AND child.parent_order_id IS NULL
  AND parent.parent_order_id IS NULL AND parent.id <> child.id
  AND parent.customer_id = child.customer_id
  AND product.payload->>'imported' = 'true'
  AND parent_item.title_fa !~ '^Installment #[0-9]+ for Order #[0-9]+$'
  AND child.order_status NOT IN ('cancelled', 'refunded')
  AND parent.order_status NOT IN ('cancelled', 'refunded')
  AND child.final_payable_toman > 0 AND parent.final_payable_toman > 0
  AND parent.discount_toman = 0 AND parent.shipping_fee_toman = 0
  AND NOT EXISTS (SELECT 1 FROM order_items other WHERE other.order_id = child.id AND other.id <> item.id)
  AND NOT EXISTS (SELECT 1 FROM order_items other WHERE other.order_id = parent.id AND other.id <> parent_item.id)
  AND NOT EXISTS (SELECT 1 FROM payment_installments pi WHERE pi.order_id IN (child.id, parent.id))
  AND NOT EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = child.id)
  AND NOT EXISTS (SELECT 1 FROM settlement_items s WHERE s.order_id = child.id)
  AND NOT EXISTS (SELECT 1 FROM wallet_transactions w WHERE w.related_order_id = child.id)
  AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.entity_kind = 'Order' AND a.entity_id::text IN (child.id::text, parent.id::text))
  AND NOT EXISTS (
    SELECT 1 FROM payments p WHERE p.order_id IN (child.id, parent.id)
      AND p.status NOT IN ('succeeded', 'rejected', 'failed')
  );

CREATE TEMP TABLE legacy_installment_repairs ON COMMIT DROP AS
SELECT parent_id, order_item_id, parent_wp_id, deposit, invoice,
  count(*)::integer + 1 AS stages
FROM legacy_installment_candidates c
GROUP BY parent_id, order_item_id, parent_wp_id, deposit, invoice
HAVING min(stage) = 2 AND max(stage) = count(*) + 1
  AND count(DISTINCT stage) = count(*)
  -- WooCommerce rounded thirds independently (156667 * 3 = 470001).
  AND abs(deposit + sum(amount) - invoice) <= 1
  AND NOT EXISTS (
    SELECT 1 FROM (
      SELECT c2.child_id AS id, c2.amount AS amount FROM legacy_installment_candidates c2 WHERE c2.parent_id = c.parent_id
      UNION ALL SELECT c.parent_id, c.deposit
    ) stage_order
    WHERE (SELECT count(*) FROM payments p WHERE p.order_id = stage_order.id AND p.status = 'succeeded') > 1
      OR ((SELECT count(*) FROM payments p WHERE p.order_id = stage_order.id AND p.status = 'succeeded') = 1
        AND (SELECT sum(amount_toman) FROM payments p WHERE p.order_id = stage_order.id AND p.status = 'succeeded') <> stage_order.amount)
  );

INSERT INTO payment_plans (id, slug, name_fa, installment_count, interest_rate_percent, is_active)
SELECT gen_random_uuid(), 'wp-shell-' || parent_wp_id,
  'اقساط سفارش WP-' || parent_wp_id, stages, 0, false
FROM legacy_installment_repairs
ON CONFLICT (slug) DO NOTHING;

CREATE TEMP TABLE legacy_installment_stages ON COMMIT DROP AS
SELECT r.parent_id, r.order_item_id, r.parent_wp_id, c.child_id AS source_order_id,
  c.stage, c.amount, c.created_at
FROM legacy_installment_repairs r JOIN legacy_installment_candidates c USING (parent_id)
UNION ALL
SELECT r.parent_id, r.order_item_id, r.parent_wp_id, r.parent_id, 1, r.deposit, o.created_at
FROM legacy_installment_repairs r JOIN orders o ON o.id = r.parent_id;

INSERT INTO payment_installments
  (id, payment_plan_id, order_id, order_item_id, installment_number, amount_toman,
   due_at, due_label_fa, status, paid_at, payment_id)
SELECT gen_random_uuid(), plan.id, s.parent_id, s.order_item_id, s.stage, s.amount,
  NULL, CASE WHEN s.stage = 1 THEN 'پیش‌پرداخت (ووکامرس)' ELSE 'قسط ' || s.stage || ' (ووکامرس)' END,
  CASE WHEN payment.id IS NOT NULL THEN 'paid' ELSE 'pending' END,
  COALESCE(payment.reviewed_at, payment.created_at), payment.id
FROM legacy_installment_stages s
JOIN payment_plans plan ON plan.slug = 'wp-shell-' || s.parent_wp_id
LEFT JOIN payments payment ON payment.order_id = s.source_order_id AND payment.status = 'succeeded';

UPDATE payments payment SET order_id = c.parent_id
FROM legacy_installment_candidates c JOIN legacy_installment_repairs r USING (parent_id)
WHERE payment.order_id = c.child_id;

UPDATE orders child SET parent_order_id = c.parent_id, updated_at = now()
FROM legacy_installment_candidates c JOIN legacy_installment_repairs r USING (parent_id)
WHERE child.id = c.child_id;

UPDATE order_items item SET installment_plan_id = plan.id
FROM legacy_installment_repairs r
JOIN payment_plans plan ON plan.slug = 'wp-shell-' || r.parent_wp_id
WHERE item.id = r.order_item_id;

UPDATE orders parent SET final_payable_toman = r.invoice,
  payment_status = CASE
    WHEN NOT EXISTS (SELECT 1 FROM payment_installments pi WHERE pi.order_id = parent.id AND pi.status <> 'paid') THEN 'paid'
    WHEN EXISTS (SELECT 1 FROM payment_installments pi WHERE pi.order_id = parent.id AND pi.status = 'paid') THEN 'partially_paid'
    ELSE 'pending' END,
  updated_at = now()
FROM legacy_installment_repairs r WHERE parent.id = r.parent_id;

INSERT INTO order_events (id, order_id, from_status, to_status, note)
SELECT gen_random_uuid(), parent.id, parent.order_status, parent.order_status,
  'اصلاح واردات اقساط: سفارش‌های پرداخت به اقساط سفارش اصلی متصل شدند؛ مبلغ فاکتور قبلی: ' || r.deposit
FROM legacy_installment_repairs r JOIN orders parent ON parent.id = r.parent_id;

-- Import placeholders were archived automatically, without an administrator's
-- decision. Restore real product records to draft, preserving storefront hiding
-- and every explicit archive action. Payment-only pseudo-products stay hidden.
UPDATE products product SET status = 'draft', updated_at = now()
WHERE product.status = 'archived' AND product.payload->>'imported' = 'true'
  AND product.slug ~ '^wp-[0-9]+$'
  AND COALESCE(product.payload->>'orderItemName', '') !~ '^Installment #[0-9]+ for Order #[0-9]+$'
  AND COALESCE(product.payload->>'orderItemName', '') <> 'شارژ کیف پول'
  AND NOT EXISTS (
    SELECT 1 FROM audit_logs a WHERE a.entity_kind = 'Product' AND a.entity_id::text = product.id::text
      AND (a.action = 'DELETE_PRODUCT' OR a.new_value->>'status' = 'archived')
  );

-- Recount affected customer purchases without counting payment source records.
UPDATE customers customer SET
  total_orders = (SELECT count(*) FROM orders o WHERE o.customer_id = customer.id AND o.parent_order_id IS NULL),
  total_spent_toman = (
    SELECT COALESCE(sum(p.amount_toman), 0) FROM payments p JOIN orders o ON o.id = p.order_id
    WHERE o.customer_id = customer.id AND o.parent_order_id IS NULL
      AND o.order_status NOT IN ('cancelled', 'refunded') AND p.status = 'succeeded'
  ) + (
    SELECT COALESCE(sum(pi.amount_toman), 0) FROM payment_installments pi JOIN orders o ON o.id = pi.order_id
    WHERE o.customer_id = customer.id AND o.parent_order_id IS NULL
      AND o.order_status NOT IN ('cancelled', 'refunded') AND pi.status = 'paid' AND pi.payment_id IS NULL
  ),
  outstanding_toman = (
    SELECT COALESCE(sum(CASE
      WHEN EXISTS (SELECT 1 FROM payment_installments pi WHERE pi.order_id = o.id)
        THEN (SELECT COALESCE(sum(amount_toman) FILTER (WHERE status <> 'paid'), 0) FROM payment_installments pi WHERE pi.order_id = o.id)
      ELSE GREATEST(o.final_payable_toman - (SELECT COALESCE(sum(amount_toman), 0) FROM payments p WHERE p.order_id = o.id AND p.status = 'succeeded'), 0)
    END), 0)
    FROM orders o WHERE o.customer_id = customer.id AND o.parent_order_id IS NULL
      AND o.order_status NOT IN ('cancelled', 'refunded')
  ),
  first_order_at = (SELECT min(created_at) FROM orders o WHERE o.customer_id = customer.id AND o.parent_order_id IS NULL),
  last_order_at = (SELECT max(created_at) FROM orders o WHERE o.customer_id = customer.id AND o.parent_order_id IS NULL),
  updated_at = now()
WHERE customer.id IN (SELECT o.customer_id FROM orders o JOIN legacy_installment_repairs r ON r.parent_id = o.id);
COMMIT;
