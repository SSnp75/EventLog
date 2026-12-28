-- Places (metro areas) and per-event scope columns. Adds tables and nullable columns only.

CREATE TABLE places (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  region text NOT NULL,
  country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  time_zone text NOT NULL
);

INSERT INTO places (slug, name, region, country_code, latitude, longitude, time_zone) VALUES
  ('san-francisco-ca', 'San Francisco, CA', 'CA', 'US', 37.7749, -122.4194, 'America/Los_Angeles'),
  ('los-angeles-ca', 'Los Angeles, CA', 'CA', 'US', 34.0522, -118.2437, 'America/Los_Angeles'),
  ('new-york-ny', 'New York, NY', 'NY', 'US', 40.7128, -74.0060, 'America/New_York'),
  ('chicago-il', 'Chicago, IL', 'IL', 'US', 41.8781, -87.6298, 'America/Chicago'),
  ('austin-tx', 'Austin, TX', 'TX', 'US', 30.2672, -97.7431, 'America/Chicago'),
  ('seattle-wa', 'Seattle, WA', 'WA', 'US', 47.6062, -122.3321, 'America/Los_Angeles');

ALTER TABLE events
  ADD COLUMN region text,
  ADD COLUMN country_code text,
  ADD COLUMN provider text CHECK (provider IN ('ticketmaster', 'ics')),
  ADD COLUMN source_score double precision CHECK (source_score IS NULL OR (source_score >= 0 AND source_score <= 1)),
  ADD COLUMN also_listed_by text[] NOT NULL DEFAULT '{}';

-- Backfill. The country backfill assumes the existing site is US-based, so existing
-- events with no country_code are marked 'US'.
UPDATE events
  SET provider = split_part(external_id, ':', 1)
  WHERE source = 'agent'
    AND provider IS NULL
    AND split_part(external_id, ':', 1) IN ('ticketmaster', 'ics');

UPDATE events SET country_code = 'US' WHERE country_code IS NULL;

CREATE INDEX events_country_listing_idx
  ON events (country_code, starts_at)
  WHERE status = 'published';

CREATE TABLE user_home_places (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  place_id uuid NOT NULL REFERENCES places (id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);
