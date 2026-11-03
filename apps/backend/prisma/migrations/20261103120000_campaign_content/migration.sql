ALTER TABLE "campaigns" ADD COLUMN "terms_fa" TEXT;
ALTER TABLE "campaign_updates"
  ADD COLUMN "image_urls" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "video_url" TEXT,
  ADD COLUMN "production_stage" TEXT;
