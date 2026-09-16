-- ============================================================================
--  Move ALL products to a new publisher named «بایگیم» (buy-game)
--  Idempotent: safe to run multiple times.
--
--  Run inside the backend container (has DATABASE_URL in its env):
--    npx prisma db execute --file scripts/move-all-products-to-buygame.sql --schema prisma/schema.prisma
--
--  Or from the host with psql:
--    docker exec -i <postgres-container> psql -U <user> -d <db> < scripts/move-all-products-to-buygame.sql
--
--  Notes:
--   • The publisher is created only if the slug "buy-game" does not exist yet.
--   • If "buy-game" already exists (rerun), the UPDATE below simply re-targets
--     all products to it — no duplicate publisher is created.
--   • The UPDATE is skipped entirely if every product already belongs to it.
--   • Everything runs in one transaction.
-- ============================================================================

BEGIN;

-- 1) Create the publisher if it does not exist (slug-unique ⇒ idempotent).
INSERT INTO publishers (id, slug, name_fa, is_verified, status, share_percent, created_at, updated_at)
SELECT
  gen_random_uuid(),
  'buy-game',
  'بایگیم',
  true,
  'active',
  0,
  now(),
  now()
WHERE NOT EXISTS (SELECT 1 FROM publishers WHERE slug = 'buy-game');

-- 2) Move every product to «بایگیم» (no-op when already there).
UPDATE products p
SET publisher_id = pub.id,
    updated_at   = now()
FROM publishers pub
WHERE pub.slug = 'buy-game'
  AND p.publisher_id <> pub.id;

-- 3) Show the result (works in psql; ignored harmlessly by prisma db execute).
DO $$
DECLARE
  total  bigint;
  moved  bigint;
  pub_id uuid;
BEGIN
  SELECT id INTO pub_id FROM publishers WHERE slug = 'buy-game';
  SELECT count(*), count(*) FILTER (WHERE publisher_id = pub_id)
    INTO total, moved
  FROM products;
  RAISE NOTICE 'بایگیم (buy-game): % of % products now assigned.', moved, total;
END $$;

COMMIT;
