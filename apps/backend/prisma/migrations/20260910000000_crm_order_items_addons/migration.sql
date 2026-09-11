-- CRM order-item management: purchasable product addons.
ALTER TABLE "order_items" ADD COLUMN "has_addons" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "product_addons" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "title_fa" TEXT NOT NULL,
    "description" TEXT,
    "price_toman" BIGINT NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_addons_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ordered_item_addons" (
    "id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "addon_id" UUID,
    "title_fa" TEXT NOT NULL,
    "price_toman" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ordered_item_addons_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "product_addons_product_id_idx" ON "product_addons"("product_id");
CREATE INDEX "ordered_item_addons_order_item_id_idx" ON "ordered_item_addons"("order_item_id");

ALTER TABLE "product_addons" ADD CONSTRAINT "product_addons_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ordered_item_addons" ADD CONSTRAINT "ordered_item_addons_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ordered_item_addons" ADD CONSTRAINT "ordered_item_addons_addon_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "product_addons"("id") ON DELETE SET NULL ON UPDATE CASCADE;
