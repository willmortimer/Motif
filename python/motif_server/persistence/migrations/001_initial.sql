-- Initial Motif store: identities, cache entries, and legacy imports.
-- Bytes live on disk under .motif/objects/sha256/; this database does not
-- store payloads. Migrations must stay idempotent so a crash before the
-- schema_migrations insert can re-apply safely.

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artifacts (
    sha256 TEXT PRIMARY KEY CHECK (length(sha256) = 64),
    media_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
    relative_path TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cache_entries (
    cache_key TEXT PRIMARY KEY,
    artifact_sha256 TEXT NOT NULL REFERENCES artifacts (sha256),
    status TEXT NOT NULL CHECK (status IN ('published', 'historical')),
    payload_json TEXT NOT NULL,
    schema_version INTEGER NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS historical_imports (
    legacy_key TEXT PRIMARY KEY,
    artifact_sha256 TEXT REFERENCES artifacts (sha256),
    provenance_json TEXT NOT NULL,
    complete INTEGER NOT NULL CHECK (complete IN (0, 1))
);

CREATE INDEX IF NOT EXISTS cache_entries_artifact_sha256
    ON cache_entries (artifact_sha256);

CREATE INDEX IF NOT EXISTS historical_imports_artifact_sha256
    ON historical_imports (artifact_sha256);
