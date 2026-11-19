CREATE TABLE "digipay_transactions" (
 "id" UUID NOT NULL, "order_id" UUID NOT NULL, "amount_toman" BIGINT NOT NULL,
 "callback_nonce" TEXT NOT NULL, "ticket" TEXT, "redirect_url" TEXT,
 "tracking_code" TEXT, "purchase_type" INTEGER, "status" TEXT NOT NULL DEFAULT 'created',
 "delivery_date" TIMESTAMPTZ, "delivery_reported_at" TIMESTAMPTZ,
 "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ NOT NULL,
 CONSTRAINT "digipay_transactions_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "digipay_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "digipay_transactions_order_id_key" ON "digipay_transactions"("order_id");
CREATE UNIQUE INDEX "digipay_transactions_tracking_code_key" ON "digipay_transactions"("tracking_code");
CREATE INDEX "digipay_transactions_status_updated_at_idx" ON "digipay_transactions"("status", "updated_at");
CREATE TABLE "digipay_refunds" (
 "id" UUID NOT NULL, "purchase_id" UUID NOT NULL, "payment_id" UUID NOT NULL,
 "amount_toman" BIGINT NOT NULL, "refund_type" INTEGER NOT NULL, "tracking_code" TEXT,
 "status" TEXT NOT NULL DEFAULT 'created', "result_code" INTEGER, "requested_by" UUID NOT NULL,
 "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ NOT NULL,
 CONSTRAINT "digipay_refunds_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "digipay_refunds_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "digipay_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "digipay_refunds_purchase_id_created_at_idx" ON "digipay_refunds"("purchase_id", "created_at");
CREATE INDEX "digipay_refunds_status_updated_at_idx" ON "digipay_refunds"("status", "updated_at");
