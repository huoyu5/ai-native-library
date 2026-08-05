import type Database from "better-sqlite3";
import { registerCatalogRecord, registerCopy, registerPatron } from "../index";
import type { Copy, Patron } from "../index";

/** Seed provenance every helper writes, so callers don't repeat it. */
const DEV_SEED = { provenance: "dev-seed", actor: "system", source: "dev-seed" } as const;

/**
 * Registers one active patron（王小明）and one on-shelf copy (C0001) under
 * 《草房子》. Shared by borrow/return tests so their setups don't drift.
 */
export function seedPatronAndCopy(db: Database.Database, at: Date): { patron: Patron; copy: Copy } {
  const patron = registerPatron(db, { name: "王小明", isActive: true, ...DEV_SEED, at });
  const record = registerCatalogRecord(db, {
    title: "草房子",
    author: "曹文轩",
    isbn: "978-7-5334-4031-6",
    fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
    ...DEV_SEED,
    at,
  });
  const copy = registerCopy(db, {
    barcode: "C0001",
    catalogRecordId: record.id,
    disposition: "on-shelf",
    ...DEV_SEED,
    at,
  });
  if (!copy.ok) {
    throw new Error(`seed copy failed: ${copy.message}`);
  }
  return { patron, copy: copy.value };
}
