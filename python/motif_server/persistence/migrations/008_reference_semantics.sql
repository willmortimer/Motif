-- Semantic reference rows are keyed by id, not by content hash.
-- Object bytes remain content-addressed in the blob store (unique by sha256).
-- Multiple reference_records may share one sha256 with distinct id/role/description.

CREATE TABLE reference_records_v08 (
    id TEXT PRIMARY KEY,
    sha256 TEXT NOT NULL,
    media_type TEXT NOT NULL,
    role TEXT NOT NULL,
    importance TEXT NOT NULL,
    group_name TEXT NOT NULL,
    description TEXT NOT NULL,
    pack_id TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('original', 'crop', 'mask', 'trace')),
    created_at TEXT NOT NULL
);

INSERT INTO reference_records_v08 (
    id, sha256, media_type, role, importance,
    group_name, description, pack_id, kind, created_at
)
SELECT
    id, sha256, media_type, role, importance,
    group_name, description, pack_id, kind, created_at
FROM reference_records;

DROP TABLE reference_records;

ALTER TABLE reference_records_v08 RENAME TO reference_records;

CREATE INDEX IF NOT EXISTS reference_records_sha256
    ON reference_records (sha256);

CREATE INDEX IF NOT EXISTS reference_records_pack_id
    ON reference_records (pack_id);

CREATE INDEX IF NOT EXISTS reference_records_created
    ON reference_records (created_at, id);
