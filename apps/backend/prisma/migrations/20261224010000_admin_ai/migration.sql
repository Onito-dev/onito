ALTER TABLE community_world_settings
 ADD COLUMN product_model text,
 ADD COLUMN fallback_endpoint text,
 ADD COLUMN fallback_model text,
 ADD COLUMN fallback_secret text,
 ADD COLUMN daily_limit int NOT NULL DEFAULT 0,
 ADD COLUMN monthly_limit int NOT NULL DEFAULT 0,
 ADD COLUMN token_rate numeric(15,5) NOT NULL DEFAULT 0;
ALTER TABLE community_world_events
 ADD COLUMN model text,
 ADD COLUMN cost_usd numeric(18,8);
