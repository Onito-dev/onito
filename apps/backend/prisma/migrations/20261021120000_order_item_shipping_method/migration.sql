-- Per-game shipping: each order line remembers the shipping method chosen for
-- it, so one order can ship different games with different methods.
--
-- NULL is intentional for legacy rows (and for lines added by an older panel):
-- their shipping is still described by the order-level Shipment row.
ALTER TABLE "order_items" ADD COLUMN "shipping_method_id" UUID;

CREATE INDEX "order_items_shipping_method_id_idx" ON "order_items"("shipping_method_id");

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_shipping_method_id_fkey"
  FOREIGN KEY ("shipping_method_id") REFERENCES "shipping_methods"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
