ALTER TABLE community_editions
  ADD COLUMN producer_name text,
  ADD COLUMN removed_at timestamptz;

CREATE TABLE community_edition_ratings (
  edition_id uuid NOT NULL REFERENCES community_editions(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edition_id, user_id)
);
CREATE INDEX community_edition_ratings_user_id_idx ON community_edition_ratings (user_id);
