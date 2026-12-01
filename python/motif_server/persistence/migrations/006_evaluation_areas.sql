-- Allow fidelity and comparative evaluation areas. SQLite cannot alter a
-- CHECK constraint in place, so rebuild the table once.

CREATE TABLE evaluations_v04 (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    area TEXT NOT NULL CHECK (
        area IN ('engineering', 'perceptual', 'creative', 'fidelity', 'comparative')
    ),
    gate INTEGER NOT NULL CHECK (gate IN (0, 1)),
    summary TEXT NOT NULL,
    record_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

INSERT INTO evaluations_v04 (
    id, subject_id, area, gate, summary, record_json, created_at, updated_at
)
SELECT id, subject_id, area, gate, summary, record_json, created_at, updated_at
FROM evaluations;

DROP TABLE evaluations;

ALTER TABLE evaluations_v04 RENAME TO evaluations;

CREATE INDEX IF NOT EXISTS evaluations_subject_created
    ON evaluations (subject_id, created_at);
