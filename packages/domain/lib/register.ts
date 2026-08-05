import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { writeAuditEvent } from "./audit";
import type {
  CatalogKeyField,
  CatalogRecord,
  CommandContext,
  Copy,
  CopyDisposition,
  FieldSource,
  Patron,
  Result,
} from "./types";

/** Input for {@link registerPatron}. */
export interface RegisterPatronInput extends CommandContext {
  name: string;
  isActive: boolean;
  provenance: FieldSource;
}

/** Registers a Patron（借阅读者）. Writes an Audit Event for the mutation. */
export function registerPatron(db: Database.Database, input: RegisterPatronInput): Patron {
  const at = input.at ?? new Date();
  const createdAt = at.toISOString();
  const id = randomUUID();

  const insert = db.transaction((): Patron => {
    db.prepare(
      "INSERT INTO patrons (id, name, is_active, provenance, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(id, input.name, input.isActive ? 1 : 0, input.provenance, createdAt);

    writeAuditEvent(
      db,
      input,
      "register-patron",
      `注册借阅读者「${input.name}」`,
      { name: input.name, isActive: input.isActive, provenance: input.provenance },
      { patronId: id },
      at,
    );

    return { id, name: input.name, isActive: input.isActive, provenance: input.provenance, createdAt };
  });

  return insert();
}

/** Input for {@link registerCatalogRecord}. */
export interface RegisterCatalogRecordInput extends CommandContext {
  title: string;
  author: string;
  isbn: string;
  provenance: FieldSource;
  fieldProvenance: Record<CatalogKeyField, FieldSource>;
}

/**
 * Registers a Catalog Record（书目记录）with field-level provenance on its key
 * fields (ADR 0005). Writes an Audit Event for the mutation.
 */
export function registerCatalogRecord(
  db: Database.Database,
  input: RegisterCatalogRecordInput,
): CatalogRecord {
  const at = input.at ?? new Date();
  const createdAt = at.toISOString();
  const id = randomUUID();

  const insert = db.transaction((): CatalogRecord => {
    db.prepare(
      `INSERT INTO catalog_records (id, title, author, isbn, provenance, field_provenance, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.title,
      input.author,
      input.isbn,
      input.provenance,
      JSON.stringify(input.fieldProvenance),
      createdAt,
    );

    writeAuditEvent(
      db,
      input,
      "register-catalog-record",
      `登记书目「${input.title}」`,
      {
        title: input.title,
        author: input.author,
        isbn: input.isbn,
        provenance: input.provenance,
        fieldProvenance: input.fieldProvenance,
      },
      { catalogRecordId: id },
      at,
    );

    return {
      id,
      title: input.title,
      author: input.author,
      isbn: input.isbn,
      provenance: input.provenance,
      fieldProvenance: input.fieldProvenance,
      createdAt,
    };
  });

  return insert();
}

/** Input for {@link registerCopy}. */
export interface RegisterCopyInput extends CommandContext {
  /** Accession Barcode（馆藏条码）— the copy's permanent physical identity. */
  barcode: string;
  catalogRecordId: string;
  disposition: CopyDisposition;
  provenance: FieldSource;
}

/**
 * Registers a Copy（馆藏册）under a Catalog Record. The Accession Barcode is
 * permanent and never reused (CONTEXT.md), so a duplicate is rejected. Writes
 * an Audit Event for the mutation.
 */
export function registerCopy(
  db: Database.Database,
  input: RegisterCopyInput,
): Result<Copy, "barcode-already-exists"> {
  const at = input.at ?? new Date();
  const createdAt = at.toISOString();
  const id = randomUUID();

  const insert = db.transaction((): Result<Copy, "barcode-already-exists"> => {
    const existing = db.prepare("SELECT id FROM copies WHERE barcode = ?").get(input.barcode);
    if (existing !== undefined) {
      return {
        ok: false,
        reason: "barcode-already-exists",
        message: `馆藏条码 ${input.barcode} 已登记，条码永久唯一不可复用`,
      };
    }

    db.prepare(
      `INSERT INTO copies (id, barcode, catalog_record_id, disposition, provenance, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, input.barcode, input.catalogRecordId, input.disposition, input.provenance, createdAt);

    writeAuditEvent(
      db,
      input,
      "register-copy",
      `登记馆藏册（条码 ${input.barcode}）`,
      {
        barcode: input.barcode,
        catalogRecordId: input.catalogRecordId,
        disposition: input.disposition,
        provenance: input.provenance,
      },
      { copyId: id },
      at,
    );

    return {
      ok: true,
      value: {
        id,
        barcode: input.barcode,
        catalogRecordId: input.catalogRecordId,
        disposition: input.disposition,
        provenance: input.provenance,
        createdAt,
      },
    };
  });

  return insert();
}
