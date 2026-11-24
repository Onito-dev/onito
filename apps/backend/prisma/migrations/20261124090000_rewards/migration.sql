CREATE TABLE "reward_medals" (
  "id" UUID NOT NULL,
  "publisher_id" UUID,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "criteria" JSONB NOT NULL,
  "discount" JSONB,
  "report_enabled" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "starts_at" TIMESTAMPTZ,
  "ends_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "reward_medals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reward_medals_window_check" CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "starts_at" < "ends_at"),
  CONSTRAINT "reward_medals_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "reward_claims" (
  "medal_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "coupon_id" UUID NOT NULL,
  "claimed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reward_claims_pkey" PRIMARY KEY ("medal_id", "user_id"),
  CONSTRAINT "reward_claims_medal_id_fkey" FOREIGN KEY ("medal_id") REFERENCES "reward_medals"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_claims_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "reward_claims_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "reward_medals_publisher_id_active_idx" ON "reward_medals"("publisher_id", "active");
CREATE UNIQUE INDEX "reward_claims_coupon_id_key" ON "reward_claims"("coupon_id");
CREATE INDEX "reward_claims_user_id_idx" ON "reward_claims"("user_id");
CREATE INDEX "product_reviews_user_id_status_idx" ON "product_reviews"("user_id", "status");

INSERT INTO "permissions" ("id", "slug", "description") VALUES
  (gen_random_uuid(), 'rewards.read', 'مشاهده مدال‌ها و آمار جوایز'),
  (gen_random_uuid(), 'rewards.manage', 'ساخت و ویرایش مدال‌ها و جوایز')
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id FROM "roles" r CROSS JOIN "permissions" p
WHERE r.slug IN ('publisher', 'admin', 'super_admin') AND p.slug IN ('rewards.read', 'rewards.manage')
ON CONFLICT DO NOTHING;

INSERT INTO "reward_medals" ("id", "title", "description", "criteria", "report_enabled", "active", "updated_at") VALUES
  ('a8b5a603-a54f-4fb9-9833-e1c17ec1aa91', 'اولین میز گروهی', 'یک میز گروهی را در ابزارهای اونیتو به پایان برسان و گزارش بازی‌هایت را دانلود کن.', '[{"kind":"table","target":1}]', true, true, CURRENT_TIMESTAMP),
  ('0f0c74f6-06d6-4c4a-824f-53d375204525', 'اولین خرید', 'با اولین سفارش پرداخت‌شده از فروشگاه اونیتو این مدال را می‌گیری.', '[{"kind":"order","target":1}]', false, true, CURRENT_TIMESTAMP),
  ('0678c38d-6ee0-4f85-8637-104550ea9d53', 'از فروشگاه تا میز بازی', 'یک خرید، یک نظر تأییدشده و یک بازی گروهی در کنار هم.', '[{"kind":"order","target":1},{"kind":"review","target":1},{"kind":"table","target":1}]', false, true, CURRENT_TIMESTAMP);
