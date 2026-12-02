-- Immutable reference registry. Original bytes live in the object store;
-- this table stores metadata only. Same content (sha256) maps to one row.

CREATE TABLE IF NOT EXISTS reference_records (
    id TEXT PRIMARY KEY,
    sha256 TEXT NOT NULL UNIQUE,
    media_type TEXT NOT NULL,
    role TEXT NOT NULL,
    importance TEXT NOT NULL,
    group_name TEXT NOT NULL,
    description TEXT NOT NULL,
    pack_id TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('original', 'crop', 'mask', 'trace')),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS reference_records_pack_id
    ON reference_records (pack_id);

CREATE INDEX IF NOT EXISTS reference_records_created
    ON reference_records (created_at, id);
