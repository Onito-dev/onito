-- CreateTable
CREATE TABLE "product_payment_plans" (
    "product_id" UUID NOT NULL,
    "payment_plan_id" UUID NOT NULL,

    CONSTRAINT "product_payment_plans_pkey" PRIMARY KEY ("product_id","payment_plan_id")
);

-- AddForeignKey
ALTER TABLE "product_payment_plans" ADD CONSTRAINT "product_payment_plans_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_payment_plans" ADD CONSTRAINT "product_payment_plans_payment_plan_id_fkey" FOREIGN KEY ("payment_plan_id") REFERENCES "payment_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: For existing products that support installments, associate them with all currently active payment plans
INSERT INTO "product_payment_plans" ("product_id", "payment_plan_id")
SELECT p."id", pp."id"
FROM "products" p
CROSS JOIN "payment_plans" pp
WHERE p."installment_supported" = true AND pp."is_active" = true
ON CONFLICT DO NOTHING;
