import type Database from "better-sqlite3";
import type { CatalogKeyField, CatalogRecord, Copy, FieldSource, Patron } from "./types";

/**
 * Read-only resolution queries (ADR 0009): fuzzy matching for read/search,
 * exact identity lookup for writes. Reading never mutates, so these queries
 * write no audit events — ADR 0006 audits mutations, and the orchestration
 * layer records its own events for the physically meaningful steps (scan).
 */

export interface FindPatronsQuery {
  /** Substring matched against the Patron name (fuzzy, LIKE). */
  name: string;
  /**
   * Include inactive patrons. Default false: only active patrons may borrow
   * (ADR 0009 — a write target must be a valid, usable object).
   */
  includeInactive?: boolean;
}

interface PatronRow {
  id: string;
  name: string;
  is_active: number;
  provenance: FieldSource;
  created_at: string;
}

function toPatron(row: PatronRow): Patron {
  return {
    id: row.id,
    name: row.name,
    isActive: row.is_active === 1,
    provenance: row.provenance,
    createdAt: row.created_at,
  };
}

/** Finds active Patrons whose name contains `query.name`; see FindPatronsQuery. */
export function findPatrons(db: Database.Database, query: FindPatronsQuery): Patron[] {
  const rows = db
    .prepare(
      `SELECT id, name, is_active, provenance, created_at FROM patrons
       WHERE name LIKE ? ${query.includeInactive ? "" : "AND is_active = 1"}
       ORDER BY name`,
    )
    .all(`%${query.name}%`) as PatronRow[];
  return rows.map(toPatron);
}

/** Looks up one Patron by id; null when absent. */
export function getPatron(db: Database.Database, id: string): Patron | null {
  const row = db
    .prepare("SELECT id, name, is_active, provenance, created_at FROM patrons WHERE id = ?")
    .get(id) as PatronRow | undefined;
  return row === undefined ? null : toPatron(row);
}

export interface FindCatalogRecordsQuery {
  /** Substring matched against the title. */
  title?: string;
  /** Substring matched against the author. */
  author?: string;
}

interface CatalogRecordRow {
  id: string;
  title: string;
  author: string;
  isbn: string;
  provenance: FieldSource;
  field_provenance: string;
  created_at: string;
}

function toCatalogRecord(row: CatalogRecordRow): CatalogRecord {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    isbn: row.isbn,
    provenance: row.provenance,
    fieldProvenance: JSON.parse(row.field_provenance) as Record<CatalogKeyField, FieldSource>,
    createdAt: row.created_at,
  };
}

/**
 * Finds Catalog Records whose title/author contain the given substrings.
 * At least one of `title` / `author` must be provided.
 */
export function findCatalogRecords(
  db: Database.Database,
  query: FindCatalogRecordsQuery,
): CatalogRecord[] {
  const clauses: string[] = [];
  const params: string[] = [];
  if (query.title !== undefined) {
    clauses.push("title LIKE ?");
    params.push(`%${query.title}%`);
  }
  if (query.author !== undefined) {
    clauses.push("author LIKE ?");
    params.push(`%${query.author}%`);
  }
  if (clauses.length === 0) {
    return [];
  }
  const rows = db
    .prepare(
      `SELECT id, title, author, isbn, provenance, field_provenance, created_at
       FROM catalog_records WHERE ${clauses.join(" AND ")} ORDER BY title`,
    )
    .all(...params) as CatalogRecordRow[];
  return rows.map(toCatalogRecord);
}

/** Looks up one Catalog Record by id; null when absent. */
export function getCatalogRecord(db: Database.Database, id: string): CatalogRecord | null {
  const row = db
    .prepare(
      `SELECT id, title, author, isbn, provenance, field_provenance, created_at
       FROM catalog_records WHERE id = ?`,
    )
    .get(id) as CatalogRecordRow | undefined;
  return row === undefined ? null : toCatalogRecord(row);
}

interface CopyRow {
  id: string;
  barcode: string;
  catalog_record_id: string;
  disposition: Copy["disposition"];
  provenance: FieldSource;
  created_at: string;
}

function toCopy(row: CopyRow): Copy {
  return {
    id: row.id,
    barcode: row.barcode,
    catalogRecordId: row.catalog_record_id,
    disposition: row.disposition,
    provenance: row.provenance,
    createdAt: row.created_at,
  };
}

/**
 * Looks up the physical Copy identified by its Accession Barcode — the
 * scanned identity (ADR 0014); null when no such copy exists.
 */
export function getCopyByBarcode(db: Database.Database, barcode: string): Copy | null {
  const row = db
    .prepare(
      `SELECT id, barcode, catalog_record_id, disposition, provenance, created_at
       FROM copies WHERE barcode = ?`,
    )
    .get(barcode) as CopyRow | undefined;
  return row === undefined ? null : toCopy(row);
}
