ALTER TABLE "campaigns"
  ADD COLUMN "quota_reached_manually" BOOLEAN NOT NULL DEFAULT false;
