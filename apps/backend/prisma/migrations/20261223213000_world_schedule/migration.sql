-- Previous switches could be enabled implicitly. Require explicit scheduling after upgrade.
UPDATE community_world_settings SET auto_sync=false, enrich=false;
ALTER TABLE community_world_settings
  ALTER COLUMN auto_sync SET DEFAULT false,
  ALTER COLUMN auto_sync SET NOT NULL,
  ALTER COLUMN enrich SET DEFAULT false,
  ADD COLUMN github_time text NOT NULL DEFAULT '08:00' CHECK (github_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD COLUMN api_time text NOT NULL DEFAULT '09:00' CHECK (api_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD COLUMN api_minutes integer CHECK (api_minutes BETWEEN 1 AND 1440),
  ADD COLUMN github_due timestamptz,
  ADD COLUMN api_due timestamptz;

-- Use the Tehran civil day regardless of the database or app server time zone.
CREATE FUNCTION community_next_daily(at_time text, anchor timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE STRICT AS $$
  SELECT ((local_now::date + (local_now::time >= at_time::time)::int) + at_time::time)
         AT TIME ZONE 'Asia/Tehran'
  FROM (SELECT anchor AT TIME ZONE 'Asia/Tehran' AS local_now) t
$$;
