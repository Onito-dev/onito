CREATE TABLE community_documents (
 id uuid PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('game','article')), slug text NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','scheduled','published','archived')),
 revision integer NOT NULL DEFAULT 1, data jsonb NOT NULL, published_data jsonb,
 publish_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(kind,slug)
);
CREATE INDEX community_documents_kind_status_idx ON community_documents(kind,status);
CREATE UNIQUE INDEX community_game_bgg_unique ON community_documents ((data->>'bggId')) WHERE kind='game' AND data->>'bggId' IS NOT NULL;
CREATE TABLE community_editions (
 id uuid PRIMARY KEY, game_id uuid NOT NULL REFERENCES community_documents(id) ON DELETE RESTRICT,
 name text NOT NULL, language text NOT NULL, publisher_id uuid REFERENCES publishers(id) ON DELETE RESTRICT, year integer
);
CREATE INDEX community_editions_game_id_idx ON community_editions(game_id);
CREATE TABLE community_game_products (
 game_id uuid NOT NULL REFERENCES community_documents(id) ON DELETE RESTRICT,
 edition_id uuid REFERENCES community_editions(id) ON DELETE RESTRICT,
 product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
 PRIMARY KEY(game_id,product_id)
);
CREATE TABLE community_revisions (
 document_id uuid NOT NULL REFERENCES community_documents(id) ON DELETE RESTRICT, revision integer NOT NULL,
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, data jsonb NOT NULL, status text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(document_id,revision)
);
CREATE TABLE community_redirects (kind text NOT NULL, slug text NOT NULL, document_id uuid NOT NULL REFERENCES community_documents(id) ON DELETE RESTRICT, PRIMARY KEY(kind,slug));
CREATE TABLE community_operations (actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, request_id uuid NOT NULL, hash text NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,request_id));
CREATE TABLE community_scoring_bindings (game_slug text PRIMARY KEY, pack_id text NOT NULL, version integer NOT NULL, enabled boolean NOT NULL DEFAULT true, revision integer NOT NULL DEFAULT 1);
INSERT INTO community_scoring_bindings(game_slug,pack_id,version) VALUES ('catan','catan-base',1);
INSERT INTO permissions(id,slug,description) VALUES
 (gen_random_uuid(),'community.games.read','مشاهدهٔ بانک بازی'),
 (gen_random_uuid(),'community.games.write','ویرایش بانک بازی'),
 (gen_random_uuid(),'community.games.publish','انتشار بانک بازی'),
 (gen_random_uuid(),'community.articles.read','مشاهدهٔ تحریریه'),
 (gen_random_uuid(),'community.articles.write','ویرایش تحریریه'),
 (gen_random_uuid(),'community.articles.publish','انتشار تحریریه'),
 (gen_random_uuid(),'community.sessions.read','نظارت فنی جلسه‌ها'),
 (gen_random_uuid(),'community.sessions.support','بستن دعوت جلسه با دلیل'),
 (gen_random_uuid(),'community.scoring.write','مدیریت اتصال بستهٔ قوانین'),
 (gen_random_uuid(),'community.shelf.read','آمار تجمیعی شلف'),
 (gen_random_uuid(),'community.audit.read','خواندن فعالیت جامعه') ON CONFLICT (slug) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
 SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.slug IN ('admin','super_admin') AND p.slug LIKE 'community.%' ON CONFLICT DO NOTHING;
