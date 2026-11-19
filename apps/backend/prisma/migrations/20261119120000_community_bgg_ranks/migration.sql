CREATE TABLE community_bgg_ratings (
  bgg_id integer PRIMARY KEY,
  rank integer,
  average double precision,
  weighted double precision,
  votes integer NOT NULL,
  imported_at timestamptz NOT NULL
);

CREATE TABLE community_bgg_sync (
  id integer PRIMARY KEY CHECK (id = 1),
  last_attempt timestamptz,
  last_success timestamptz,
  last_automatic_attempt timestamptz,
  last_automatic_success timestamptz,
  source text,
  total integer,
  matched integer,
  error text
);
INSERT INTO community_bgg_sync(id) VALUES (1);

INSERT INTO permissions(id,slug,description) VALUES
  (gen_random_uuid(),'community.bgg.manage','مدیریت همگام‌سازی آمار BGG')
ON CONFLICT (slug) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
  SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
  WHERE r.slug IN ('admin','super_admin') AND p.slug = 'community.bgg.manage'
ON CONFLICT DO NOTHING;
