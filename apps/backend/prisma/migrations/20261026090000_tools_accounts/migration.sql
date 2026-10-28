CREATE TABLE "tools_accounts" (
  "user_id" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "revision" INTEGER NOT NULL DEFAULT 0 CHECK ("revision" >= 0)
);
CREATE TABLE "tools_records" (
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "collection" TEXT NOT NULL CHECK ("collection" IN ('shelf','session','music','preferences','audio','legacy')),
  "key" TEXT NOT NULL,
  "data" JSONB,
  "deleted" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL CHECK ("version" > 0),
  "changed_at_revision" INTEGER NOT NULL,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("user_id", "collection", "key"),
  CHECK (("deleted" AND "data" IS NULL) OR (NOT "deleted" AND "data" IS NOT NULL))
);
CREATE INDEX "tools_records_user_id_changed_at_revision_idx" ON "tools_records"("user_id", "changed_at_revision");
CREATE TABLE "tools_audio" (
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "id" TEXT NOT NULL,
  "bytes" BYTEA NOT NULL,
  "size" INTEGER NOT NULL CHECK ("size" > 0 AND "size" <= 83886080),
  "mime" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("user_id", "id")
);
CREATE TABLE "tools_operations" (
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "request_id" UUID NOT NULL,
  "hash" TEXT NOT NULL,
  "result" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("user_id", "request_id")
);
CREATE INDEX "tools_operations_user_id_created_at_idx" ON "tools_operations"("user_id", "created_at");
