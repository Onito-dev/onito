-- =============================================================================
-- Onito Commerce Platform — PostgreSQL schema
-- Serves four independent apps via the backend API:
--   store, admin-panel, publisher-panel, backend
--
-- Conventions:
--   * UUID primary keys, timestamptz, snake_case.
--   * Statuses are TEXT + CHECK constraints (cheaper to evolve than native enums).
--   * Money is BIGINT tomans (no floating point).
--   * Every table has created_at / updated_at where meaningful.
--   * Indexes are declared for every foreign key and every filter/sort hot path.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto"; -- gen_random_uuid()

-- ---------------------------------------------------------------------------
-- 1. IDENTITY & RBAC
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone         TEXT UNIQUE,                         -- login (Iranian store)
  email         TEXT UNIQUE,
  password_hash TEXT,                                -- argon2id/bcrypt (backend)
  display_name  TEXT NOT NULL DEFAULT '',             -- how the store ADDRESSES the customer
  full_name     TEXT NOT NULL DEFAULT '',             -- real name (نام و نام خانوادگی); the invoice/parcel name lives on the address/order
  username      TEXT UNIQUE,
  status        TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','suspended','deleted')),
  -- SSO / WordPress bridge
  wp_user_id    BIGINT UNIQUE,
  telegram_id   TEXT,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT NOT NULL UNIQUE,   -- super_admin, admin, sales_manager, publisher, customer...
  name_fa     TEXT NOT NULL,
  is_system   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT NOT NULL UNIQUE,   -- products.read, orders.refund, approvals.review...
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE role_permissions (
  role_id       UUID NOT NULL REFERENCES roles(id)       ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_roles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE otps (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone       TEXT NOT NULL,
  code_hash   TEXT NOT NULL,
  purpose     TEXT NOT NULL DEFAULT 'login',   -- login | register
  expires_at  TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_otps_phone ON otps(phone, purpose, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. CUSTOMERS (CRM) — 1:1 extension of users
-- ---------------------------------------------------------------------------
CREATE TABLE customers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  -- denormalised metrics, recomputed by the backend for fast reads
  total_orders        INTEGER NOT NULL DEFAULT 0,
  total_spent_toman   BIGINT  NOT NULL DEFAULT 0,
  first_order_at      TIMESTAMPTZ,
  last_order_at       TIMESTAMPTZ,
  outstanding_toman   BIGINT  NOT NULL DEFAULT 0,   -- unpaid installments
  internal_notes      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE customer_addresses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  title         TEXT,
  recipient_name TEXT NOT NULL,
  phone         TEXT NOT NULL,
  province      TEXT NOT NULL,
  city          TEXT NOT NULL,
  postal_code   TEXT,
  full_address  TEXT NOT NULL,
  is_default    BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE customer_tags (
  id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug    TEXT NOT NULL UNIQUE,   -- vip, kickstarter_customer, payment_overdue...
  name_fa TEXT NOT NULL
);

CREATE TABLE customer_tag_links (
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  tag_id      UUID NOT NULL REFERENCES customer_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (customer_id, tag_id)
);

CREATE TABLE customer_activities (          -- CRM timeline / support history
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL,                -- order, payment, note, support, tag_change...
  summary     TEXT NOT NULL,
  meta        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_customer_activities_customer ON customer_activities(customer_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3. PUBLISHERS (vendors) & their users
-- ---------------------------------------------------------------------------
CREATE TABLE publishers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE,
  name_fa         TEXT NOT NULL,
  name_en         TEXT,
  logo_url        TEXT,
  banner_url      TEXT,
  description_fa  TEXT,
  website         TEXT,
  city            TEXT,
  founded_year    INT,
  is_verified     BOOLEAN NOT NULL DEFAULT false,
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','suspended','closed')),
  -- financial config
  share_percent   NUMERIC(5,2) NOT NULL DEFAULT 0,  -- publisher share, e.g. 85.00
  bank_card_number TEXT,
  bank_sheba       TEXT,
  bank_account_holder TEXT,
  contact_person   TEXT,
  contact_email    TEXT,
  contact_phone    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE publisher_members (             -- which users act on behalf of a publisher
  publisher_id UUID NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (publisher_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 4. CATALOG
-- ---------------------------------------------------------------------------
CREATE TABLE categories (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug      TEXT NOT NULL UNIQUE,
  name_fa   TEXT NOT NULL,
  parent_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE tags (
  id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug    TEXT NOT NULL UNIQUE,
  name_fa TEXT NOT NULL
);

CREATE TABLE products (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug             TEXT NOT NULL UNIQUE,
  publisher_id     UUID NOT NULL REFERENCES publishers(id) ON DELETE RESTRICT,
  title_fa         TEXT NOT NULL,
  title_en         TEXT,
  sku              TEXT UNIQUE,
  isbn             TEXT,
  barcode          TEXT,
  -- product type
  product_type     TEXT NOT NULL DEFAULT 'regular'
                   CHECK (product_type IN ('regular','pre_order','kickstarter','coming_soon','out_of_stock')),
  status           TEXT NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','active','archived')),
  -- pricing
  price_toman      BIGINT NOT NULL DEFAULT 0,
  original_price_toman BIGINT,
  -- board-game specs
  min_players       INT,
  max_players       INT,
  best_player_count TEXT,
  min_playtime_min  INT,
  max_playtime_min  INT,
  min_age           INT,
  complexity_weight NUMERIC(3,2),   -- 1.00..5.00
  box_length_mm     INT,
  box_width_mm      INT,
  box_height_mm     INT,
  weight_grams      INT,
  designer          TEXT,
  author            TEXT,
  translator        TEXT,
  language          TEXT,
  release_year      INT,
  bgg_id            BIGINT,
  bgg_rank          INT,
  rating            NUMERIC(3,2) NOT NULL DEFAULT 0,
  reviews_count     INT NOT NULL DEFAULT 0,
  -- content
  short_description_fa TEXT,
  description_fa       TEXT,
  features_fa          JSONB NOT NULL DEFAULT '[]',
  contents_list_fa     JSONB NOT NULL DEFAULT '[]',
  cover_url            TEXT,
  gallery_urls         JSONB NOT NULL DEFAULT '[]',
  video_url            TEXT,
  installment_supported BOOLEAN NOT NULL DEFAULT false,
  target_quota_count   INT,
  min_advance_deposit_percent INT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_products_publisher ON products(publisher_id);
CREATE INDEX idx_products_status ON products(status);
CREATE INDEX idx_products_type ON products(product_type);

CREATE TABLE product_variants (               -- editions
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id         UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  publisher_label    TEXT,
  language           TEXT,
  release_year       INT,
  price_modifier_toman BIGINT NOT NULL DEFAULT 0,
  in_stock           BOOLEAN NOT NULL DEFAULT false,
  notes              TEXT,
  sort_order         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_product_variants_product ON product_variants(product_id);

CREATE TABLE product_images (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  alt_fa     TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE product_categories (
  product_id  UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, category_id)
);

CREATE TABLE product_tags (
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  tag_id     UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, tag_id)
);

-- ---------------------------------------------------------------------------
-- 5. KICKSTARTER / PRE-ORDER CAMPAIGNS (selling products, not donations)
-- ---------------------------------------------------------------------------
CREATE TABLE campaigns (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE,
  publisher_id    UUID NOT NULL REFERENCES publishers(id) ON DELETE RESTRICT,
  product_id      UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  title_fa        TEXT NOT NULL,
  title_en        TEXT,
  summary_fa      TEXT,
  story_fa        TEXT,
  hero_banner_url TEXT,
  prototype_urls  JSONB NOT NULL DEFAULT '[]',
  video_url       TEXT,
  -- pricing & goals
  goal_toman      BIGINT NOT NULL DEFAULT 0,
  raised_toman    BIGINT NOT NULL DEFAULT 0,
  base_price_toman BIGINT NOT NULL DEFAULT 0,
  early_bird_price_toman BIGINT,
  early_bird_limit INT,
  minimum_order   INT NOT NULL DEFAULT 1,
  maximum_capacity INT,
  target_quota_count INT,
  -- timeline
  start_date      TIMESTAMPTZ,
  end_date        TIMESTAMPTZ,
  estimated_delivery TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','scheduled','active','successfully_funded','ended','failed','cancelled','fulfilled')),
  installment_supported BOOLEAN NOT NULL DEFAULT false,
  min_advance_deposit_percent INT,
  risks_fa        TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_campaigns_publisher ON campaigns(publisher_id);
CREATE INDEX idx_campaigns_status ON campaigns(status);

CREATE TABLE campaign_tiers (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id        UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  title_fa           TEXT NOT NULL,
  title_en           TEXT,
  price_toman        BIGINT NOT NULL DEFAULT 0,
  pledge_amount_toman BIGINT,
  original_price_toman BIGINT,
  description_fa     TEXT,
  includes_fa        JSONB NOT NULL DEFAULT '[]',
  estimated_delivery TIMESTAMPTZ,
  backers_count      INT NOT NULL DEFAULT 0,
  limit_count        INT,
  is_featured        BOOLEAN NOT NULL DEFAULT false,
  sort_order         INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE campaign_stretch_goals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id   UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  amount_toman  BIGINT NOT NULL,
  title_fa      TEXT NOT NULL,
  description_fa TEXT,
  is_unlocked   BOOLEAN NOT NULL DEFAULT false,
  sort_order    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE campaign_updates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  title_fa    TEXT NOT NULL,
  content_fa  TEXT,
  is_backers_only BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ
);

CREATE TABLE campaign_faqs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  question_fa TEXT NOT NULL,
  answer_fa   TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------------
-- 6. ORDERS
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number   TEXT NOT NULL UNIQUE,
  customer_id    UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  -- totals
  total_items_toman   BIGINT NOT NULL DEFAULT 0,
  sleeves_total_toman BIGINT NOT NULL DEFAULT 0,
  discount_toman      BIGINT NOT NULL DEFAULT 0,
  shipping_fee_toman  BIGINT NOT NULL DEFAULT 0,
  final_payable_toman BIGINT NOT NULL DEFAULT 0,
  -- state
  payment_status TEXT NOT NULL DEFAULT 'pending'
                 CHECK (payment_status IN ('pending','pending_receipt','receipt_uploaded','under_review','verified_paid','paid','partially_paid','rejected','refunded','partially_refunded','cancelled')),
  order_status   TEXT NOT NULL DEFAULT 'pending_payment'
                 CHECK (order_status IN ('pending_payment','in_review','processing','preparing','ready_to_ship','shipped','delivered','completed','cancelled','refunded','partially_refunded')),
  -- delivery
  address_id     UUID REFERENCES customer_addresses(id) ON DELETE SET NULL,
  recipient_name TEXT,
  recipient_phone TEXT,
  -- notes & timeline
  customer_notes TEXT,
  internal_notes TEXT,
  coupon_code    TEXT,
  wp_order_id    BIGINT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_status ON orders(order_status);
CREATE INDEX idx_orders_payment_status ON orders(payment_status);
CREATE INDEX idx_orders_created ON orders(created_at DESC);

CREATE TABLE order_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id      UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_variant_id UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  campaign_id     UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  campaign_tier_id UUID REFERENCES campaign_tiers(id) ON DELETE SET NULL,
  title_fa        TEXT NOT NULL,           -- snapshot at purchase time
  unit_price_toman BIGINT NOT NULL,
  quantity        INTEGER NOT NULL DEFAULT 1,
  addons_total_toman BIGINT NOT NULL DEFAULT 0,
  line_total_toman BIGINT NOT NULL,
  -- per-line installment selection (never cart-wide); FK added after payment_plans
  installment_plan_id UUID,
  addons_json     JSONB NOT NULL DEFAULT '[]'
);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);
CREATE INDEX idx_order_items_campaign ON order_items(campaign_id);

CREATE TABLE order_events (                 -- order timeline
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  from_status TEXT,
  to_status   TEXT,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_events_order ON order_events(order_id, created_at);

-- ---------------------------------------------------------------------------
-- 7. PAYMENTS, PLANS & INSTALLMENTS
-- ---------------------------------------------------------------------------
CREATE TABLE payment_plans (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT NOT NULL UNIQUE,   -- full, 2-installment, 3-installment...
  name_fa           TEXT NOT NULL,
  installment_count INTEGER NOT NULL DEFAULT 1,
  interest_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  description_fa    TEXT,
  is_active         BOOLEAN NOT NULL DEFAULT true
);

ALTER TABLE order_items
  ADD CONSTRAINT fk_order_items_installment_plan
  FOREIGN KEY (installment_plan_id) REFERENCES payment_plans(id);

CREATE TABLE payments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  customer_id    UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  amount_toman   BIGINT NOT NULL,
  method         TEXT NOT NULL CHECK (method IN ('online_gateway','card_to_card','wallet','manual')),
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','under_review','succeeded','failed','refunded','rejected')),
  -- card-to-card receipt (required for card_to_card, never a tracking code only)
  receipt_image_url TEXT,
  tracking_code     TEXT,
  sender_card_last4 TEXT,
  reference_id      TEXT,                   -- gateway transaction id
  reviewed_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_payments_order ON payments(order_id);
CREATE INDEX idx_payments_customer ON payments(customer_id);
CREATE INDEX idx_payments_status ON payments(status);

CREATE TABLE payment_installments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_plan_id UUID REFERENCES payment_plans(id) ON DELETE SET NULL,
  order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id   UUID REFERENCES order_items(id) ON DELETE SET NULL,  -- per-line installments
  installment_number INTEGER NOT NULL,
  amount_toman    BIGINT NOT NULL,
  due_at          TIMESTAMPTZ,
  due_label_fa    TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','under_review','paid','overdue','cancelled','rejected')),
  paid_at         TIMESTAMPTZ,
  payment_id      UUID REFERENCES payments(id) ON DELETE SET NULL,     -- links to the receipt/payment
  UNIQUE (order_id, order_item_id, installment_number)
);
CREATE INDEX idx_payment_installments_order ON payment_installments(order_id);
CREATE INDEX idx_payment_installments_status ON payment_installments(status);
CREATE INDEX idx_payment_installments_due ON payment_installments(due_at);

-- ---------------------------------------------------------------------------
-- 8. WALLET
-- ---------------------------------------------------------------------------
CREATE TABLE wallets (
  customer_id     UUID PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  balance_toman   BIGINT NOT NULL DEFAULT 0,
  blocked_toman   BIGINT NOT NULL DEFAULT 0,
  cashback_toman  BIGINT NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE wallet_transactions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('deposit','withdraw','order_pay','installment_pay','cashback','refund')),
  amount_toman BIGINT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','under_review','succeeded','failed','rejected')),
  title_fa     TEXT,
  receipt_image_url TEXT,
  tracking_code TEXT,
  related_order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wallet_transactions_customer ON wallet_transactions(customer_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 9. INVENTORY
-- ---------------------------------------------------------------------------
CREATE TABLE inventory (
  product_id       UUID PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  current_stock    INTEGER NOT NULL DEFAULT 0,
  reserved_stock   INTEGER NOT NULL DEFAULT 0,
  minimum_stock    INTEGER NOT NULL DEFAULT 0,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE inventory_transactions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('added','removed','reserved','released','manual_adjustment')),
  quantity    INTEGER NOT NULL,
  reason      TEXT,
  order_id    UUID REFERENCES orders(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_inventory_tx_product ON inventory_transactions(product_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 10. COUPONS
-- ---------------------------------------------------------------------------
CREATE TABLE coupons (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL UNIQUE,
  kind              TEXT NOT NULL CHECK (kind IN ('percentage','fixed_amount')),
  value             NUMERIC(12,2) NOT NULL,        -- percent, or fixed tomans
  min_purchase_toman BIGINT,
  max_discount_toman BIGINT,
  usage_limit       INTEGER,
  usage_count       INTEGER NOT NULL DEFAULT 0,
  starts_at         TIMESTAMPTZ,
  expires_at        TIMESTAMPTZ,
  is_active         BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE coupon_restrictions (             -- product/category/customer/campaign scoping
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id    UUID NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  scope        TEXT NOT NULL CHECK (scope IN ('product','category','customer','campaign')),
  entity_id    UUID NOT NULL
);
CREATE INDEX idx_coupon_restrictions_coupon ON coupon_restrictions(coupon_id);

-- ---------------------------------------------------------------------------
-- 11. SHIPPING
-- ---------------------------------------------------------------------------
CREATE TABLE shipping_methods (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_fa     TEXT NOT NULL,
  carrier     TEXT,
  base_cost_toman BIGINT NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE shipments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method_id      UUID REFERENCES shipping_methods(id) ON DELETE SET NULL,
  tracking_number TEXT,
  carrier        TEXT,
  tracking_url   TEXT,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','shipped','in_transit','delivered','returned')),
  shipped_at     TIMESTAMPTZ,
  delivered_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_shipments_order ON shipments(order_id);

-- ---------------------------------------------------------------------------
-- 12. SETTLEMENTS (historical / READ-ONLY)
-- Onito has NO admin-side payout: the customer transfers card-to-card directly
-- into the publisher's own card (publishers.bank_card_number) and the PUBLISHER
-- confirms the receipt. These tables only preserve rows written before that was
-- clarified; there is no create/approve/pay API and no settlements.create/approve
-- permission. Do not add a payout mutation without a money-flow decision.
-- ---------------------------------------------------------------------------
CREATE TABLE settlements (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id   UUID NOT NULL REFERENCES publishers(id) ON DELETE RESTRICT,
  period_start   TIMESTAMPTZ NOT NULL,
  period_end     TIMESTAMPTZ NOT NULL,
  gross_sales_toman BIGINT NOT NULL DEFAULT 0,
  discounts_toman   BIGINT NOT NULL DEFAULT 0,
  refunds_toman     BIGINT NOT NULL DEFAULT 0,
  net_sales_toman   BIGINT NOT NULL DEFAULT 0,
  publisher_share_toman BIGINT NOT NULL DEFAULT 0,
  store_share_toman BIGINT NOT NULL DEFAULT 0,
  final_amount_toman BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft','pending','approved','paid','cancelled')),
  paid_at        TIMESTAMPTZ,
  transaction_id TEXT,
  notes          TEXT,
  created_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_settlements_publisher ON settlements(publisher_id, created_at DESC);
CREATE INDEX idx_settlements_status ON settlements(status);

CREATE TABLE settlement_items (              -- orders behind a historical settlement row
  settlement_id UUID NOT NULL REFERENCES settlements(id) ON DELETE CASCADE,
  order_id      UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  net_toman     BIGINT NOT NULL DEFAULT 0,
  share_toman   BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (settlement_id, order_id)
);

-- ---------------------------------------------------------------------------
-- 13. NOTIFICATIONS
-- ---------------------------------------------------------------------------
CREATE TABLE notifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,   -- order_created, payment_succeeded, low_stock, approval_request...
  title_fa      TEXT NOT NULL,
  body_fa       TEXT,
  entity_kind   TEXT,
  entity_id     UUID,
  is_read       BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

-- ---------------------------------------------------------------------------
-- 14. APPROVALS (publisher-submitted changes)
-- ---------------------------------------------------------------------------
CREATE TABLE approval_requests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id  UUID NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  requester_id  UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  entity_kind   TEXT NOT NULL,   -- product, price, stock, discount, campaign...
  entity_id     UUID NOT NULL,
  proposed_changes JSONB NOT NULL DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','rejected','withdrawn')),
  reviewer_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  review_note   TEXT,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_approval_requests_publisher ON approval_requests(publisher_id, status, created_at DESC);
CREATE INDEX idx_approval_requests_status ON approval_requests(status);

-- ---------------------------------------------------------------------------
-- 15. AUDIT LOGS
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  role_slug    TEXT,
  action       TEXT NOT NULL,        -- UPDATE_PRODUCT, ORDER_REFUND, SETTLEMENT_APPROVE...
  entity_kind  TEXT NOT NULL,
  entity_id    UUID,
  previous_value JSONB,
  new_value      JSONB,
  ip           TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_kind, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id, created_at DESC);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC);

-- ---------------------------------------------------------------------------
-- 16. CONTENT
-- ---------------------------------------------------------------------------
CREATE TABLE blog_posts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT NOT NULL UNIQUE,
  title_fa    TEXT NOT NULL,
  body_fa     TEXT,
  cover_url   TEXT,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  author_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  -- SEO
  seo_title   TEXT, seo_description TEXT, canonical_url TEXT, og_image_url TEXT, robots TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE pages (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug      TEXT NOT NULL UNIQUE,
  title_fa  TEXT NOT NULL,
  body_fa   TEXT,
  status    TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  seo_title TEXT, seo_description TEXT, canonical_url TEXT, og_image_url TEXT, robots TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE faqs (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_fa TEXT NOT NULL,
  answer_fa   TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE banners (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  placement TEXT NOT NULL,   -- home_hero, campaign_section...
  title_fa  TEXT,
  image_url TEXT,
  link_url  TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------------
-- 17. SETTINGS (key/value per app scope)
-- ---------------------------------------------------------------------------
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
