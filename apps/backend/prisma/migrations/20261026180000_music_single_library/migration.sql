-- Tracks, votes, favorites, queue IDs and private audio bytes are retained.
ALTER TABLE "music_tracks" DROP COLUMN "phase";
UPDATE "music_tracks" SET "title" = CASE
  WHEN id LIKE 'scene:%:setup' THEN 'قطعهٔ یک'
  WHEN id LIKE 'scene:%:play' THEN 'قطعهٔ دو'
  WHEN id LIKE 'scene:%:climax' THEN 'قطعهٔ سه'
  ELSE title END, "updated_at" = CURRENT_TIMESTAMP
WHERE source = 'generated';

-- Retire the mixer and category metadata and notify each account's delta replica.
WITH affected AS (
  SELECT DISTINCT user_id FROM tools_records
  WHERE (collection = 'music' AND data ? 'ambience') OR (collection = 'audio' AND data ? 'phase')
), revisions AS (
  UPDATE tools_accounts a SET revision = a.revision + 1 FROM affected x
  WHERE a.user_id = x.user_id RETURNING a.user_id, a.revision
)
UPDATE tools_records r SET data = CASE WHEN collection = 'music' THEN data - 'ambience' ELSE data - 'phase' END,
  version = r.version + 1, changed_at_revision = a.revision, updated_at = CURRENT_TIMESTAMP
FROM revisions a WHERE r.user_id = a.user_id AND
  ((collection = 'music' AND data ? 'ambience') OR (collection = 'audio' AND data ? 'phase'));
