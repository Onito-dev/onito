import { Prisma } from '@prisma/client';
import type { RewardActivityKind } from '@onito/shared-types';

type Db = Prisma.TransactionClient;
type ActivityRow = {
  kind: RewardActivityKind;
  publisherId: string | null;
  count: number | null;
  id: string | null;
  title: string | null;
  at: Date | null;
};

function completedTables(userId: string) {
  return Prisma.sql`
    SELECT r.id, r.title, r.game_slug, r.state, mine.seat_id,
           to_timestamp((r.state->>'finishedAt')::double precision / 1000) AS at
    FROM game_members mine
    JOIN game_rooms r ON r.id = mine.room_id
    WHERE mine.user_id = ${userId}::uuid
      AND mine.role IN ('host', 'player') AND mine.seat_id IS NOT NULL
      AND r.state->>'phase' = 'finished'
      AND jsonb_typeof(r.state->'finishedAt') = 'number'
      AND jsonb_typeof(r.state->'elapsedMs') = 'number'
      AND r.state->'elapsedMs' >= '300000'::jsonb
      AND EXISTS (
        SELECT 1 FROM game_members other
        WHERE other.room_id = r.id AND other.user_id <> mine.user_id
          AND other.role IN ('host', 'player') AND other.seat_id IS NOT NULL
      )
  `;
}

const tablePublishers = Prisma.sql`
  WITH published_games AS (
    SELECT id, COALESCE(published_data->>'slug', slug) AS slug,
           CASE WHEN published_data->>'bggId' ~ '^[0-9]{1,9}$'
                THEN (published_data->>'bggId')::bigint END AS bgg_id
    FROM community_documents
    WHERE kind = 'game' AND status <> 'archived'
      AND (published_data IS NOT NULL OR status = 'published')
  ), slugs AS (
    SELECT id, slug FROM published_games
    UNION
    SELECT g.id, alias.slug FROM published_games g
    JOIN community_redirects alias ON alias.document_id = g.id AND alias.kind = 'game'
  ), publishers AS (
    SELECT e.game_id, e.publisher_id FROM community_editions e
    WHERE e.removed_at IS NULL AND e.publisher_id IS NOT NULL
    UNION
    SELECT link.game_id, p.publisher_id FROM community_game_products link
    JOIN products p ON p.id = link.product_id
    UNION
    SELECT g.id, p.publisher_id FROM published_games g JOIN products p ON p.bgg_id = g.bgg_id
  )
  SELECT s.slug, p.publisher_id FROM slugs s JOIN publishers p ON p.game_id = s.id
  UNION
  SELECT legacy.slug, p.publisher_id
  FROM (VALUES ('catan', 13), ('wingspan', 266192), ('dune-imperium', 316554),
               ('scythe', 169786), ('terraforming-mars', 167791), ('splendor', 148228),
               ('nemesis', 167355), ('secret-hitler', 188834)) legacy(slug, bgg_id)
  JOIN products p ON p.bgg_id = legacy.bgg_id
  WHERE NOT EXISTS (SELECT 1 FROM slugs s WHERE s.slug = legacy.slug)
`;

export async function getRewardActivity(db: Db, userId: string, withRecent = false) {
  const rows = await db.$queryRaw<ActivityRow[]>(Prisma.sql`
    WITH paid AS (
      SELECT o.id, o.order_number AS title, o.created_at AS at
      FROM customers c JOIN orders o ON o.customer_id = c.id
      WHERE c.user_id = ${userId}::uuid AND o.payment_status = 'paid'
        AND o.order_status NOT IN ('cancelled', 'refunded', 'partially_refunded', 'returned')
        AND o.parent_order_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = o.id AND s.status = 'returned')
        AND EXISTS (
          SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.line_kind = 'product'
        )
    ), reviewed AS (
      SELECT r.id, p.publisher_id, p.title_fa AS title, COALESCE(r.moderated_at, r.created_at) AS at
      FROM product_reviews r JOIN products p ON p.id = r.product_id
      WHERE r.user_id = ${userId}::uuid AND r.status = 'approved'
    ), tables AS (${completedTables(userId)}),
    table_publishers AS (${tablePublishers}),
    scoped AS (
      SELECT 'order'::text AS kind, p.publisher_id, o.id
      FROM paid o JOIN order_items i ON o.id = i.order_id AND i.line_kind = 'product'
      JOIN products p ON p.id = i.product_id
      UNION ALL
      SELECT 'review', publisher_id, id FROM reviewed
      UNION ALL
      SELECT 'table', p.publisher_id, t.id FROM tables t JOIN table_publishers p ON p.slug = t.game_slug
    ), all_activity AS (
      SELECT 'order'::text AS kind, id, title, at FROM paid
      UNION ALL SELECT 'review', id, title, at FROM reviewed
      UNION ALL SELECT 'table', id, title, at FROM tables
    )
    SELECT kind, publisher_id AS "publisherId", count(DISTINCT id)::int AS count,
           NULL::uuid AS id, NULL::text AS title, NULL::timestamptz AS at
    FROM scoped GROUP BY kind, publisher_id
    UNION ALL
    SELECT kind, NULL, count(*)::int, NULL, NULL, NULL FROM all_activity GROUP BY kind
    ${withRecent ? Prisma.sql`
      UNION ALL
      (SELECT kind, NULL, NULL, id, title, at FROM all_activity ORDER BY at DESC, id DESC LIMIT 20)
    ` : Prisma.empty}
  `);
  const counts = new Map<string, number>();
  const activity = [];
  for (const row of rows) {
    if (row.count !== null) {
      counts.set(`${row.publisherId ?? ''}:${row.kind}`, row.count);
    } else if (row.id && row.title !== null && row.at) {
      activity.push({ id: row.id, kind: row.kind, title: row.title, at: row.at.toISOString() });
    }
  }
  activity.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  return {
    activity,
    count: (publisherId: string | null, kind: RewardActivityKind) => counts.get(`${publisherId ?? ''}:${kind}`) ?? 0,
  };
}

export async function getTableReport(db: Db, userId: string, publisherId: string | null) {
  const rows = await db.$queryRaw<Array<{
    title: string; finishedAt: Date; minutes: number; players: number; score: number; winner: boolean;
  }>>(Prisma.sql`
    WITH tables AS (${completedTables(userId)}),
         table_publishers AS (${tablePublishers})
    SELECT t.title, t.at AS "finishedAt",
           floor((t.state->>'elapsedMs')::numeric / 60000)::int AS minutes,
           jsonb_array_length(t.state->'seats') AS players,
           (result.value->>'score')::double precision AS score,
           (result.value->>'winner')::boolean AS winner
    FROM tables t
    JOIN LATERAL jsonb_array_elements(t.state->'results') result(value)
      ON result.value->>'seatId' = t.seat_id
    ${publisherId ? Prisma.sql`
      WHERE EXISTS (SELECT 1 FROM table_publishers p
                    WHERE p.slug = t.game_slug AND p.publisher_id = ${publisherId}::uuid)
    ` : Prisma.empty}
    ORDER BY t.at DESC, t.id DESC
    LIMIT 1001
  `);
  return { truncated: rows.length > 1000, rows: rows.slice(0, 1000).map(row => ({ ...row, finishedAt: row.finishedAt.toISOString() })) };
}

// Keep historical redemptions while releasing orders cancelled before payment.
const rewardRedemptions = Prisma.sql`
  SELECT redemption.coupon_id
  FROM coupon_redemptions redemption
  LEFT JOIN orders o ON o.id = redemption.order_id
  WHERE o.id IS NULL OR o.order_status <> 'cancelled'
     OR o.payment_status NOT IN ('pending', 'rejected', 'cancelled')
`;

export async function usedRewardCoupons(db: Db, couponIds: string[]) {
  if (!couponIds.length) return new Set<string>();
  const rows = await db.$queryRaw<Array<{ couponId: string }>>(Prisma.sql`
    SELECT DISTINCT redemption.coupon_id AS "couponId"
    FROM (${rewardRedemptions}) redemption
    WHERE redemption.coupon_id IN (${Prisma.join(couponIds.map(id => Prisma.sql`${id}::uuid`))})
  `);
  return new Set(rows.map(row => row.couponId));
}

export async function rewardUsageByMedal(db: Db, medalIds: string[]) {
  if (!medalIds.length) return new Map<string, number>();
  const rows = await db.$queryRaw<Array<{ medalId: string; count: number }>>(Prisma.sql`
    SELECT claim.medal_id AS "medalId", count(DISTINCT claim.coupon_id)::int AS count
    FROM reward_claims claim
    JOIN (${rewardRedemptions}) redemption ON redemption.coupon_id = claim.coupon_id
    WHERE claim.medal_id IN (${Prisma.join(medalIds.map(id => Prisma.sql`${id}::uuid`))})
    GROUP BY claim.medal_id
  `);
  return new Map(rows.map(row => [row.medalId, row.count]));
}
