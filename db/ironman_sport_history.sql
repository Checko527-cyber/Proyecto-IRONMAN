-- Preparación para QA aislado; no aplicar a producción sin validar roles y sesión.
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
  preferred_source text NOT NULL CHECK (preferred_source IN ('intervals','strava')),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_changed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (athlete_id, id),
  UNIQUE (athlete_id, started_at, discipline)
);

CREATE TABLE IF NOT EXISTS ironman_sport.source_ids (
  athlete_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('intervals','strava')),
  external_id text NOT NULL CHECK (length(external_id) BETWEEN 1 AND 96),
  session_id uuid NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (athlete_id,provider,external_id),
  FOREIGN KEY (athlete_id,session_id) REFERENCES ironman_sport.sessions (athlete_id,id)
);

ALTER TABLE ironman_sport.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.source_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.source_ids FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA ironman_sport FROM PUBLIC, anon, authenticated;
-- Sin políticas permisivas ni grants para roles de la aplicación en este paquete.
COMMIT;
