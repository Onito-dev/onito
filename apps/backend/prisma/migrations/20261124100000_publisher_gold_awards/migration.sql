CREATE TABLE "publisher_gold_awards" (
  "id" UUID NOT NULL,
  "publisher_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "awarded_by_id" UUID,
  "reason" TEXT NOT NULL,
  "awarded_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "publisher_gold_awards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "publisher_gold_awards_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 1 AND 800),
  CONSTRAINT "publisher_gold_awards_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "publisher_gold_awards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "publisher_gold_awards_awarded_by_id_fkey" FOREIGN KEY ("awarded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "publisher_gold_awards_publisher_id_user_id_key" ON "publisher_gold_awards"("publisher_id", "user_id");
CREATE INDEX "publisher_gold_awards_user_id_idx" ON "publisher_gold_awards"("user_id");
