CREATE TABLE IF NOT EXISTS scores (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mode text NOT NULL CHECK (mode IN ('race', 'park')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 16),
  rider text NOT NULL CONSTRAINT scores_rider_check CHECK (rider ~ '^[a-z]{2,12}$'),
  score integer NOT NULL CHECK (score > 0 AND score <= 5000000),
  time_ms integer CHECK (time_ms BETWEEN 60000 AND 1200000),
  coins integer CHECK (coins BETWEEN 0 AND 400),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scores_top ON scores (mode, score DESC, created_at);
ALTER TABLE scores DROP CONSTRAINT IF EXISTS scores_rider_check;
ALTER TABLE scores ADD CONSTRAINT scores_rider_check CHECK (rider ~ '^[a-z]{2,12}$');
ALTER TABLE scores ADD COLUMN IF NOT EXISTS avatar text CONSTRAINT scores_avatar_check CHECK (avatar IS NULL OR (char_length(avatar) <= 12000 AND avatar ~ '^(face:[a-z]{2,12}|data:image/(webp|jpeg).base64,[A-Za-z0-9+/]+={0,2})$'));
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS site_settings (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS fitroom (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS outfits (id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'), rider text NOT NULL, model text NOT NULL, name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 32), adj jsonb, enabled boolean NOT NULL DEFAULT true, sort int NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS admin_users (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email text NOT NULL UNIQUE CHECK (email = lower(email)), pw_hash text, failed int NOT NULL DEFAULT 0, locked_until timestamptz, last_login timestamptz);
CREATE TABLE IF NOT EXISTS admin_setup (token_hash text PRIMARY KEY, user_id int NOT NULL REFERENCES admin_users ON DELETE CASCADE, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS admin_sessions (token_hash text PRIMARY KEY, user_id int NOT NULL REFERENCES admin_users ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, agent text);
CREATE TABLE IF NOT EXISTS admin_log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), action text NOT NULL, detail text);
