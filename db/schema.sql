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
