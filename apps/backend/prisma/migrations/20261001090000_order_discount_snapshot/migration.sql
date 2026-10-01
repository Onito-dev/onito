-- The discount a line was SOLD with, frozen at checkout.
--
-- `unit_price_toman` already freezes what the buyer pays, but not what that
-- price was discounted FROM. `products.original_price_toman` is a live column an
-- admin can change (or clear) at any time, so any "you saved X" claim computed
-- from it would silently rewrite history for every past order.
--
-- NULL = the line carried no known discount (a legacy row, or a product with no
-- original price). Nothing may be advertised for those rows — never the live
-- product's current discount.
ALTER TABLE "order_items" ADD COLUMN "original_unit_price_toman" BIGINT;

COMMENT ON COLUMN "order_items"."original_unit_price_toman" IS
  'Pre-discount unit price at sale (product or chosen campaign tier). NULL = no discount snapshot.';
