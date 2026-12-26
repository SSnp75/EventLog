-- Initial schema for EventLog. Later features add code only, not tables.

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_lower_uidx ON users (lower(email));

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);

CREATE TABLE user_interests (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN (
    'music', 'food-drink', 'arts', 'sports', 'tech',
    'outdoors', 'family', 'community', 'comedy', 'business'
  )),
  PRIMARY KEY (user_id, category)
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text,
  category text NOT NULL CHECK (category IN (
    'music', 'food-drink', 'arts', 'sports', 'tech',
    'outdoors', 'family', 'community', 'comedy', 'business'
  )),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  venue_name text,
  address text,
  city text NOT NULL,
  latitude double precision,
  longitude double precision,
  source_url text,
  image_url text,
  source text NOT NULL CHECK (source IN ('user', 'agent')),
  external_id text,
  author_id uuid REFERENCES users (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'removed')),
  summary text,
  summary_hash text,
  summary_generated_at timestamptz,
  going_count integer NOT NULL DEFAULT 0 CHECK (going_count >= 0),
  interested_count integer NOT NULL DEFAULT 0 CHECK (interested_count >= 0),
  report_count integer NOT NULL DEFAULT 0 CHECK (report_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Agent upserts match on (source, external_id). User-created events have no external_id.
CREATE UNIQUE INDEX events_source_external_uidx
  ON events (source, external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX events_listing_idx
  ON events (starts_at)
  WHERE status = 'published';

-- Queries must use this exact expression (english config, same column order) to hit the index.
CREATE INDEX events_search_idx
  ON events USING GIN (
    to_tsvector('english', title || ' ' || coalesce(venue_name, '') || ' ' || category)
  );

CREATE TABLE reactions (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  reaction text NOT NULL CHECK (reaction IN ('going', 'interested', 'not_for_me')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);

CREATE INDEX reactions_user_recent_idx ON reactions (user_id, updated_at DESC);

CREATE TABLE event_reports (
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('spam', 'wrong', 'offensive', 'other')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE agent_runs (
  id bigserial PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL,
  events_upserted integer NOT NULL DEFAULT 0,
  summaries_written integer NOT NULL DEFAULT 0,
  error text
);
