-- WooCommerce sales predate this warehouse. Installment reviews accidentally
-- reserved them here; release only their outstanding holds, never add stock or
-- reverse completed sales. Lock the ledger and counters together during repair.
BEGIN;
LOCK TABLE inventory, inventory_transactions IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE imported_order_holds ON COMMIT DROP AS
SELECT * FROM (
  SELECT DISTINCT ON (t.product_id, t.order_id)
    t.product_id, t.order_id, t.kind, ABS(t.quantity) AS quantity, t.created_at
  FROM inventory_transactions t
  JOIN orders o ON o.id = t.order_id
  WHERE o.wp_order_id IS NOT NULL
    AND t.kind IN ('reserved', 'sold', 'released')
  ORDER BY t.product_id, t.order_id, t.created_at DESC, t.id DESC
) latest
WHERE kind = 'reserved';

-- An unrelated counter discrepancy needs investigation, not a subtraction that
-- silently consumes reservations belonging to new storefront orders.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM inventory i
    JOIN (
      SELECT product_id, SUM(quantity) AS quantity
      FROM imported_order_holds GROUP BY product_id
    ) h ON h.product_id = i.product_id
    WHERE i.reserved_stock < h.quantity
  ) THEN
    RAISE EXCEPTION 'Imported order holds exceed reserved_stock; reconcile the inventory ledger before retrying this migration';
  END IF;
END $$;

UPDATE inventory i
SET reserved_stock = i.reserved_stock - h.quantity,
    updated_at = clock_timestamp()
FROM (
  SELECT product_id, SUM(quantity)::integer AS quantity
  FROM imported_order_holds GROUP BY product_id
) h
WHERE i.product_id = h.product_id;

INSERT INTO inventory_transactions
  (id, product_id, order_id, kind, quantity, reason, created_at)
SELECT gen_random_uuid(), product_id, order_id, 'released', quantity,
  'آزادسازی رزرو اشتباه سفارش واردشده؛ موجودی فیزیکی تغییری نکرد',
  GREATEST(clock_timestamp(), created_at + interval '1 microsecond')
FROM imported_order_holds;

COMMIT;
