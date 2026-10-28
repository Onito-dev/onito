CREATE TABLE "music_files" (
  "track_id" TEXT NOT NULL, "bytes" BYTEA NOT NULL, "size" INTEGER NOT NULL,
  "mime" TEXT NOT NULL, "hash" TEXT NOT NULL, "metadata_hash" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "music_files_pkey" PRIMARY KEY ("track_id"),
  CONSTRAINT "music_files_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "music_tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "music_files_size_check" CHECK ("size" > 0 AND "size" <= 83886080)
);
ALTER TABLE "music_tracks" DROP COLUMN "license_url";
