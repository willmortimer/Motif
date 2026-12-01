-- Compare overlay preferences. Append-only; newest last.

CREATE TABLE IF NOT EXISTS compare_preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    left_selector TEXT NOT NULL,
    right_selector TEXT NOT NULL,
    choice TEXT NOT NULL CHECK (choice IN ('left', 'right')),
    created_at TEXT NOT NULL
);