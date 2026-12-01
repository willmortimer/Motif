-- Evaluation preference records. Store the validated EvaluationRecord JSON;
-- never image bodies. Idempotent so a crash before the schema_migrations
-- insert can re-apply safely.

CREATE TABLE IF NOT EXISTS evaluations (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    area TEXT NOT NULL CHECK (
        area IN ('engineering', 'perceptual', 'creative')
    ),
    gate INTEGER NOT NULL CHECK (gate IN (0, 1)),
    summary TEXT NOT NULL,
    record_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS evaluations_subject_created
    ON evaluations (subject_id, created_at);
