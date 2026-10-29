-- Existing products continue using global methods until custom shipping is enabled.
ALTER TABLE "products" ADD COLUMN "use_custom_shipping" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "shipping_methods" ADD COLUMN "product_id" UUID;
CREATE INDEX "shipping_methods_product_id_idx" ON "shipping_methods"("product_id");
ALTER TABLE "shipping_methods" ADD CONSTRAINT "shipping_methods_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
