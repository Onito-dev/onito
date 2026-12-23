CREATE TABLE community_creator_approvals (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);
ALTER TABLE community_creators ADD COLUMN banner text;
ALTER TABLE community_creator_posts ADD COLUMN thumbnail text, ADD COLUMN duration_minutes integer;
ALTER TABLE community_creator_posts DROP CONSTRAINT community_creator_posts_status_check;
ALTER TABLE community_creator_posts ADD CONSTRAINT community_creator_posts_status_check
  CHECK (status IN ('draft', 'pending', 'published', 'rejected', 'archived'));
ALTER TABLE community_creator_posts ADD CONSTRAINT community_creator_video_duration
  CHECK (duration_minutes IS NULL OR (kind = 'video' AND duration_minutes BETWEEN 1 AND 1440));

CREATE TABLE community_creator_playlists (
  id uuid PRIMARY KEY,
  creator_id uuid NOT NULL REFERENCES community_creators(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  post_ids uuid[] NOT NULL DEFAULT '{}',
  public_playlist boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX community_creator_playlists_creator ON community_creator_playlists(creator_id);

CREATE TABLE community_game_comments (
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES community_documents(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  hidden boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, user_id)
);
CREATE INDEX community_game_comments_listing ON community_game_comments(game_id, hidden, updated_at DESC);
