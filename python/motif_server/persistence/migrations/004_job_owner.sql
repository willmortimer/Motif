-- Which process owns a running job. A second service must not fail a row
-- whose owner_pid is still alive. Idempotent inside the migration transaction:
-- a crash rolls this ALTER back with the schema_migrations insert.
-- Queued jobs leave owner_pid NULL until claim_next_job records its pid.

ALTER TABLE jobs ADD COLUMN owner_pid INTEGER;
