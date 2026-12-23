CREATE TABLE community_creators (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  bio text NOT NULL DEFAULT '',
  avatar text,
  team boolean NOT NULL DEFAULT false,
  public_profile boolean NOT NULL DEFAULT true,
  trusted boolean NOT NULL DEFAULT false,
  CONSTRAINT community_creator_owner CHECK (team = (owner_id IS NULL))
);

CREATE TABLE community_creator_members (
  creator_id uuid NOT NULL REFERENCES community_creators(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (creator_id, user_id)
);
CREATE INDEX community_creator_members_user ON community_creator_members(user_id, creator_id);

CREATE TABLE community_creator_follows (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES community_creators(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, creator_id)
);
CREATE INDEX community_creator_follows_creator ON community_creator_follows(creator_id);

CREATE TABLE community_creator_posts (
  id uuid PRIMARY KEY,
  creator_id uuid NOT NULL REFERENCES community_creators(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  game_id uuid NOT NULL REFERENCES community_documents(id) ON DELETE CASCADE,
  edition_id uuid REFERENCES community_editions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('video', 'pdf', 'photo', 'article')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  language text NOT NULL,
  url text,
  image text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'rejected', 'archived')),
  featured boolean NOT NULL DEFAULT false CHECK (NOT featured OR status = 'published'),
  reason text,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CHECK ((kind = 'photo') = (image IS NOT NULL)),
  CHECK ((kind IN ('video', 'pdf')) = (url IS NOT NULL)),
  CHECK ((status = 'published') = (published_at IS NOT NULL))
);
CREATE INDEX community_creator_posts_game ON community_creator_posts(game_id, status, published_at DESC);
CREATE INDEX community_creator_posts_creator ON community_creator_posts(creator_id, status, published_at DESC);
CREATE INDEX community_creator_posts_queue ON community_creator_posts(status, created_at DESC);

CREATE TABLE community_creator_moderation (
  post_id uuid NOT NULL REFERENCES community_creator_posts(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL,
  featured boolean NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, revision)
);
