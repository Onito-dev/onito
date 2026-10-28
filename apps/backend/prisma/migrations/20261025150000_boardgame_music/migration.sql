CREATE TABLE "music_tracks" (
 "id" TEXT PRIMARY KEY, "game_slug" TEXT NOT NULL, "title" TEXT NOT NULL, "phase" TEXT NOT NULL,
 "source" TEXT NOT NULL DEFAULT 'catalog', "preset" TEXT, "audio_url" TEXT, "credit" TEXT, "license_url" TEXT,
 "note" TEXT, "duration" INTEGER NOT NULL DEFAULT 0, "status" TEXT NOT NULL DEFAULT 'pending',
 "author_id" UUID REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "moderated_by_id" UUID REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "moderated_at" TIMESTAMPTZ, "rejection_reason" TEXT,
 "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ NOT NULL,
 CONSTRAINT "music_phase_check" CHECK (phase IN ('setup','play','climax')),
 CONSTRAINT "music_source_check" CHECK (source IN ('generated','catalog')),
 CONSTRAINT "music_status_check" CHECK (status IN ('pending','approved','rejected')),
 CONSTRAINT "music_duration_check" CHECK (duration BETWEEN 0 AND 86400),
 CONSTRAINT "music_approved_source_check" CHECK (status <> 'approved' OR (duration > 0 AND ((source='generated' AND preset IS NOT NULL) OR (source='catalog' AND audio_url IS NOT NULL))))
);
CREATE UNIQUE INDEX "music_tracks_game_slug_audio_url_key" ON "music_tracks"("game_slug","audio_url");
CREATE INDEX "music_tracks_game_slug_status_idx" ON "music_tracks"("game_slug","status");
CREATE INDEX "music_tracks_status_created_at_idx" ON "music_tracks"("status","created_at");
CREATE TABLE "music_votes" (
 "track_id" TEXT NOT NULL REFERENCES "music_tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "value" INTEGER NOT NULL CHECK (value IN (-1,1)),
 "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ NOT NULL,
 CONSTRAINT "music_votes_pkey" PRIMARY KEY ("track_id","user_id")
);
-- The actual procedural arrangements shipped by Tools, with no fabricated votes.
INSERT INTO music_tracks(id,game_slug,title,phase,source,preset,duration,status,updated_at)
SELECT 'scene:'||g.slug||':'||p.phase,g.slug,p.title,p.phase,'generated',g.preset,p.duration,'approved',CURRENT_TIMESTAMP
FROM (VALUES
 ('wingspan','forest-serenade'),
 ('catan','medieval-tavern'),
 ('dune-imperium','desert-dune'),
 ('scythe','diesel-orchestra'),
 ('terraforming-mars','martian-synth'),
 ('splendor','renaissance-gem'),
 ('nemesis','deep-space-horror'),
 ('secret-hitler','noir-conspiracy')
) AS g(slug,preset) CROSS JOIN (VALUES ('setup','چیدن میز',180),('play','جریان بازی',360),('climax','اوج بازی',240)) AS p(phase,title,duration);
INSERT INTO permissions(id,slug,description) VALUES (gen_random_uuid(),'music.moderate','بررسی پیشنهادهای موسیقی بردگیم') ON CONFLICT(slug) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.slug IN ('admin','super_admin') AND p.slug='music.moderate' ON CONFLICT DO NOTHING;
