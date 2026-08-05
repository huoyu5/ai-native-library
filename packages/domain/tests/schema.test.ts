import { describe, expect, it } from "vitest";
import { openDatabase } from "../index";

/** Names of the five entity tables the domain schema must provide. */
const ENTITY_TABLES = ["patrons", "catalog_records", "copies", "loans", "audit_events"];

describe("openDatabase", () => {
  it("creates the five entity tables", () => {
    const db = openDatabase(":memory:");
    const rows = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as Array<{ name: string }>;
    const names = rows.map((row) => row.name);
    for (const table of ENTITY_TABLES) {
      expect(names).toContain(table);
    }
    db.close();
  });

  it("turns on foreign key enforcement", () => {
    const db = openDatabase(":memory:");
    const row = db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number };
    expect(row.foreign_keys).toBe(1);
    db.close();
  });

  it("annotates the entity tables with field-source columns (ADR 0005)", () => {
    const db = openDatabase(":memory:");

    const columnsOf = (table: string): string[] =>
      (
        db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
      ).map((c) => c.name);

    expect(columnsOf("patrons")).toContain("provenance");
    expect(columnsOf("catalog_records")).toContain("provenance");
    expect(columnsOf("catalog_records")).toContain("field_provenance");
    expect(columnsOf("copies")).toContain("provenance");
    expect(columnsOf("audit_events")).toContain("source");
    db.close();
  });
});
