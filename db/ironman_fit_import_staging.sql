-- Draft QA only. Staging for original FIT files; not the canonical history.
-- No migration to production, public access, or grants in this package.
BEGIN;
CREATE SCHEMA IF NOT EXISTS ironman_sport;
REVOKE ALL ON SCHEMA ironman_sport FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS ironman_sport.fit_imports (
 athlete_id uuid NOT NULL,
 sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
 schema_version smallint NOT NULL CHECK (schema_version=1),
 origin text NOT NULL CHECK (origin='fit_original_atleta'),
 session_count smallint NOT NULL CHECK (session_count BETWEEN 1 AND 32),
 unassigned_count integer NOT NULL CHECK (unassigned_count BETWEEN 0 AND 200000),
 imported_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (athlete_id,sha256)
);

CREATE TABLE IF NOT EXISTS ironman_sport.fit_import_sessions (
 athlete_id uuid NOT NULL,
 sha256 text NOT NULL,
 session_index smallint NOT NULL CHECK (session_index BETWEEN 0 AND 31),
 discipline text NOT NULL CHECK (discipline IN ('bike','run','swim','other')),
 modality text NOT NULL CHECK (modality IN ('piscina','aguas_abiertas','natacion_no_especificada','bici_indoor','bici_exterior','bici_no_especificada','pista','cinta_o_indoor','carrera_exterior','carrera_no_especificada','otro','transicion')),
 started_at timestamptz NOT NULL,
 duration_s double precision CHECK (duration_s BETWEEN 0 AND 172800),
 elapsed_s double precision CHECK (elapsed_s BETWEEN 0 AND 172800),
 distance_m double precision CHECK (distance_m BETWEEN 0 AND 2000000),
 sample_count integer NOT NULL CHECK (sample_count BETWEEN 0 AND 200000),
 discarded_count integer NOT NULL CHECK (discarded_count BETWEEN 0 AND 200000),
 distance_count integer NOT NULL CHECK (distance_count BETWEEN 0 AND sample_count),
 heart_rate_count integer NOT NULL CHECK (heart_rate_count BETWEEN 0 AND sample_count),
 power_count integer NOT NULL CHECK (power_count BETWEEN 0 AND sample_count),
 cadence_count integer NOT NULL CHECK (cadence_count BETWEEN 0 AND sample_count),
 altitude_count integer NOT NULL CHECK (altitude_count BETWEEN 0 AND sample_count),
 speed_count integer NOT NULL CHECK (speed_count BETWEEN 0 AND sample_count),
 balance_count integer NOT NULL CHECK (balance_count BETWEEN 0 AND sample_count),
 gps_count integer NOT NULL CHECK (gps_count BETWEEN 0 AND sample_count),
 gps_segments integer NOT NULL CHECK (gps_segments BETWEEN 0 AND gps_count),
 gps_traversable_segments integer NOT NULL CHECK (gps_traversable_segments BETWEEN 0 AND gps_segments),
 PRIMARY KEY (athlete_id,sha256,session_index),
 FOREIGN KEY (athlete_id,sha256) REFERENCES ironman_sport.fit_imports(athlete_id,sha256)
);

ALTER TABLE ironman_sport.fit_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.fit_imports FORCE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.fit_import_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE ironman_sport.fit_import_sessions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ironman_sport.fit_imports, ironman_sport.fit_import_sessions FROM PUBLIC, anon, authenticated;
COMMIT;
