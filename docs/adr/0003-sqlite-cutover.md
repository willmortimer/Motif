# ADR 0003 — SQLite replaces the JSON cache index

## Status

Accepted for Motif v0.3.

## Context

`@motif/cache` reads and rewrites `.motif/cache/index.json` for every insertion. The cache key hashes the design file and does not include transitive geometry, fonts, or reference assets.

## Decision

- Python's sqlite3 is the only database implementation. Enable foreign keys, WAL, and a busy timeout.
- Bytes live in `.motif/objects/sha256/<aa>/<hash>`. SQLite stores identities, relationships, statuses, and validated JSON payloads.
- Publication is temp file, hash check, atomic rename, then the database commit.
- A cache key includes the operation schema version, input artifact hashes, transitive source hashes, arguments, references, font hashes, render profile, renderer versions, parameters, and environment identity.
- Dynamic imports that cannot be tracked are uncacheable.
- Legacy JSON entries import as historical artifacts when provenance is incomplete. The old index stays until the migration receipt is written. The JSON writer is then removed.
- `@motif/cache` becomes a client of this store. It does not open its own SQLite database.

## Consequences

Concurrent gallery and CLI writers no longer lose updates by rewriting a single JSON file. Lightweight Node mode does not open the database; see ADR 0006.
