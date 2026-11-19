ALTER TABLE "orders" ADD COLUMN "payment_method" TEXT NOT NULL DEFAULT 'card_to_card',
                     ADD COLUMN "gateway_fee_toman" BIGINT NOT NULL DEFAULT 0;
CREATE TABLE "torob_pay_transactions" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "amount_toman" BIGINT NOT NULL,
  "payment_token" TEXT,
  "payment_page_url" TEXT,
  "status" TEXT NOT NULL DEFAULT 'created',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "torob_pay_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "torob_pay_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "torob_pay_transactions_order_id_key" ON "torob_pay_transactions"("order_id");
CREATE INDEX "torob_pay_transactions_status_updated_at_idx" ON "torob_pay_transactions"("status", "updated_at");
