ALTER TABLE community_editions
  ADD COLUMN strengths text[] NOT NULL DEFAULT '{}',
  ADD COLUMN weaknesses text[] NOT NULL DEFAULT '{}',
  ADD COLUMN fixed_bugs text[] NOT NULL DEFAULT '{}';

CREATE TABLE community_edition_reviews (
  edition_id uuid NOT NULL REFERENCES community_editions(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  images text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edition_id, user_id)
);
CREATE INDEX community_edition_reviews_edition_id_status_updated_at_idx
  ON community_edition_reviews (edition_id, status, updated_at);
CREATE INDEX community_edition_reviews_user_id_idx ON community_edition_reviews (user_id);
