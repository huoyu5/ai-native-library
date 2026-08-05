import type Database from "better-sqlite3";
import { registerCatalogRecord, registerCopy, registerPatron } from "./register";
import type { CatalogRecord, Copy, Patron } from "./types";

/** Result of {@link seedDevData}: the seeded entities, or a no-op marker. */
export type SeedResult =
  | { seeded: true; patrons: Patron[]; catalogRecords: CatalogRecord[]; copies: Copy[] }
  | { seeded: false };

/** Input for {@link seedDevData}. */
export interface SeedDevDataInput {
  /** Clock for deterministic tests; defaults to now. */
  at?: Date;
}

const SEED_ACTOR = "system";
const SEED_SOURCE = "dev-seed";
const SEED_PROVENANCE = "dev-seed";

/**
 * Development seed data, entered through the same domain commands as real
 * data and marked with dev-seed provenance (ticket #2 criterion: seeds via
 * domain commands, provenance 开发种子). Includes an inactive patron and
 * damaged/lost/withdrawn copies so the borrow rejection paths can be
 * demonstrated. No-op on a database that already holds data.
 */
export function seedDevData(db: Database.Database, input: SeedDevDataInput = {}): SeedResult {
  const at = input.at ?? new Date();

  const existing = db.prepare("SELECT id FROM patrons LIMIT 1").get();
  if (existing !== undefined) {
    return { seeded: false };
  }

  const catalogSeed = (
    title: string,
    author: string,
    isbn: string,
  ): CatalogRecord =>
    registerCatalogRecord(db, {
      title,
      author,
      isbn,
      provenance: SEED_PROVENANCE,
      fieldProvenance: { title: SEED_PROVENANCE, author: SEED_PROVENANCE, isbn: SEED_PROVENANCE },
      actor: SEED_ACTOR,
      source: SEED_SOURCE,
      at,
    });

  const copySeed = (
    barcode: string,
    catalogRecordId: string,
    disposition: Copy["disposition"],
  ): Copy => {
    const result = registerCopy(db, {
      barcode,
      catalogRecordId,
      disposition,
      provenance: SEED_PROVENANCE,
      actor: SEED_ACTOR,
      source: SEED_SOURCE,
      at,
    });
    if (!result.ok) {
      throw new Error(`seed copy ${barcode} failed: ${result.message}`);
    }
    return result.value;
  };

  const patrons: Patron[] = [
    registerPatron(db, { name: "王小明", isActive: true, provenance: SEED_PROVENANCE, actor: SEED_ACTOR, source: SEED_SOURCE, at }),
    registerPatron(db, { name: "李小红", isActive: true, provenance: SEED_PROVENANCE, actor: SEED_ACTOR, source: SEED_SOURCE, at }),
    registerPatron(db, { name: "陈老师", isActive: true, provenance: SEED_PROVENANCE, actor: SEED_ACTOR, source: SEED_SOURCE, at }),
    registerPatron(db, { name: "赵停用", isActive: false, provenance: SEED_PROVENANCE, actor: SEED_ACTOR, source: SEED_SOURCE, at }),
  ];

  const caoFangZi = catalogSeed("草房子", "曹文轩", "978-7-5334-4031-6");
  const charlottesWeb = catalogSeed("夏洛的网", "E.B.怀特", "978-7-5327-4292-5");
  const threeBody = catalogSeed("三体", "刘慈欣", "978-7-5366-9293-0");
  const insects = catalogSeed("昆虫记", "法布尔", "978-7-5447-6647-4");
  const catalogRecords = [caoFangZi, charlottesWeb, threeBody, insects];

  const copies: Copy[] = [
    copySeed("C0001", caoFangZi.id, "on-shelf"),
    copySeed("C0002", caoFangZi.id, "damaged"),
    copySeed("C0003", caoFangZi.id, "on-shelf"),
    copySeed("C0004", charlottesWeb.id, "on-shelf"),
    copySeed("C0005", charlottesWeb.id, "on-shelf"),
    copySeed("C0006", threeBody.id, "on-shelf"),
    copySeed("C0007", threeBody.id, "lost"),
    copySeed("C0008", insects.id, "withdrawn"),
    copySeed("C0009", insects.id, "on-shelf"),
  ];

  return { seeded: true, patrons, catalogRecords, copies };
}
