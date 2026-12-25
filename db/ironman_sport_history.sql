-- Draft P0 v2: disposable QA only. Never reapply against a deployed v1 table;
-- CREATE IF NOT EXISTS is not a migration of previous constraints.
BEGIN;
CREATE SCHEMA IF NOT EXISTS ironman_sport;
REVOKE ALL ON SCHEMA ironman_sport FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS ironman_sport.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  discipline text NOT NULL CHECK (discipline IN ('bike','run','swim','other')),
  duration_s integer CHECK (duration_s BETWEEN 1 AND 172800),
  distance_m integer CHECK (distance_m BETWEEN 0 AND 2000000),
  preferred_source text NOT NULL CHECK (preferred_source IN ('fit_original_atleta','intervals','garmin_directo','mywhoosh_directo')),
  duration_source text CHECK (duration_source IN ('fit_original_atleta','intervals','garmin_directo','mywhoosh_directo')),
  distance_source text CHECK (distance_source IN ('fit_original_atleta','intervals','garmin_directo','mywhoosh_directo')),
  duration_lineage text CHECK (length(duration_lineage) BETWEEN 1 AND 256),
  distance_lineage text CHECK (length(distance_lineage) BETWEEN 1 AND 256),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_changed_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((duration_s IS NULL)=(duration_source IS NULL)),
  CHECK ((distance_m IS NULL)=(distance_source IS NULL)),
  CHECK ((duration_s IS NULL)=(duration_lineage IS NULL)),
  CHECK ((distance_m IS NULL)=(distance_lineage IS NULL)),
  UNIQUE (athlete_id, id)
);
CREATE INDEX IF NOT EXISTS sessions_athlete_time_idx ON ironman_sport.sessions(athlete_id,discipline,started_at);
CREATE TABLE IF NOT EXISTS ironman_sport.source_ids (
  athlete_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('fit_original_atleta','intervals','garmin_directo','mywhoosh_directo')),
  external_id text NOT NULL CHECK (length(external_id) BETWEEN 1 AND 96),
  session_id uuid NOT NULL,
  lineage text NOT NULL CHECK (length(lineage) BETWEEN 1 AND 256),
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (athlete_id,provider,external_id),
  FOREIGN KEY (athlete_id,session_id) REFERENCES ironman_sport.sessions (athlete_id,id)
);
CREATE TABLE IF NOT EXISTS ironman_sport.recording_keys (
  athlete_id uuid NOT NULL,
  recording_key text NOT NULL CHECK (recording_key ~ '^[0-9a-f]{64}$'),
  session_id uuid NOT NULL,
  PRIMARY KEY (athlete_id,recording_key),
  FOREIGN KEY (athlete_id,session_id) REFERENCES ironman_sport.sessions (athlete_id,id)
);
-- An ambiguous candidate never counts towards training totals; its record is
-- retained even when stronger evidence later links it.
CREATE TABLE IF NOT EXISTS ironman_sport.pending_observations (
  athlete_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('fit_original_atleta','intervals','garmin_directo','mywhoosh_directo')),
  external_id text NOT NULL CHECK (length(external_id) BETWEEN 1 AND 96),
  discipline text NOT NULL CHECK (discipline IN ('bike','run','swim','other')),
  started_at timestamptz NOT NULL,
  duration_s integer CHECK (duration_s BETWEEN 1 AND 172800),
  distance_m integer CHECK (distance_m BETWEEN 0 AND 2000000),
  lineage text NOT NULL CHECK (length(lineage) BETWEEN 1 AND 256),
  reason text NOT NULL CHECK (reason='coincidencia_sin_identidad'),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_session_id uuid,
  resolved_at timestamptz,
  CHECK ((resolved_session_id IS NULL)=(resolved_at IS NULL)),
  PRIMARY KEY (athlete_id,provider,external_id),
  FOREIGN KEY (athlete_id,resolved_session_id) REFERENCES ironman_sport.sessions(athlete_id,id)
);
ALTER TABLE ironman_sport.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.source_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.source_ids FORCE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.recording_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.recording_keys FORCE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.pending_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.pending_observations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA ironman_sport FROM PUBLIC, anon, authenticated;
COMMIT;
