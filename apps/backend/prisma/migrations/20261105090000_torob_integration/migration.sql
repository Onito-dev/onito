ALTER TABLE "orders" ADD COLUMN "torob_clid" VARCHAR(200);
CREATE INDEX "orders_torob_clid_created_at_idx" ON "orders" ("torob_clid", "created_at");
CREATE TABLE "torob_integrations" (
  "id" TEXT NOT NULL DEFAULT 'default', "settings" JSONB NOT NULL,
  "shop_token" TEXT NOT NULL DEFAULT '', "webhook_token" TEXT NOT NULL DEFAULT '',
  "last_scan_at" TIMESTAMPTZ, "last_webhook_at" TIMESTAMPTZ,
  "connection_id" TEXT, "connection_user" TEXT, "connection_state" TEXT, "connection_expires_at" TIMESTAMPTZ,
  CONSTRAINT "torob_integrations_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "torob_sync_jobs" (
  "id" UUID NOT NULL, "items" JSONB NOT NULL, "item_count" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending', "attempts" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT, "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "torob_sync_jobs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "torob_sync_jobs_status_next_attempt_at_idx" ON "torob_sync_jobs"("status", "next_attempt_at");
