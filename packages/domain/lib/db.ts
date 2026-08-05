import Database from "better-sqlite3";

/**
 * The domain's SQLite schema: one table per entity, with minimal Field
 * Provenance annotation (ADR 0005) on catalog fields and a row-level
 * provenance marker on the entities that seed data writes.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS patrons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL,
  provenance TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS catalog_records (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  isbn TEXT NOT NULL,
  provenance TEXT NOT NULL,
  field_provenance TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS copies (
  id TEXT PRIMARY KEY,
  barcode TEXT NOT NULL UNIQUE,
  catalog_record_id TEXT NOT NULL REFERENCES catalog_records(id),
  disposition TEXT NOT NULL,
  provenance TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY,
  copy_id TEXT NOT NULL REFERENCES copies(id),
  patron_id TEXT NOT NULL REFERENCES patrons(id),
  borrowed_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  returned_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_loans_open_by_copy
  ON loans(copy_id) WHERE returned_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_loans_open_by_patron
  ON loans(patron_id) WHERE returned_at IS NULL;

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  occurred_at TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  source TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

/**
 * Opens (or creates) the SQLite database at `path`, applies the domain schema
 * and turns on the connection pragmas the deployment ADR mandates (foreign
 * keys always; WAL and a write busy timeout for file-backed databases).
 *
 * Pass ":memory:" for a fresh in-memory database (tests).
 */
export function openDatabase(path: string): Database.Database {
  const db = new Database(path);
  db.pragma("foreign_keys = ON");
  if (path !== ":memory:") {
    db.pragma("journal_mode = WAL");
    db.pragma("busy_timeout = 5000");
  }
  db.exec(SCHEMA);
  return db;
}
