import { describe, expect, it } from "vitest";
import {
  findCatalogRecords,
  findPatrons,
  getCatalogRecord,
  getCopyByBarcode,
  getPatron,
  openDatabase,
  recordAuditEvent,
  registerCatalogRecord,
  registerPatron,
} from "../index";
import { seedPatronAndCopy } from "./helpers";

const DEV_SEED = { provenance: "dev-seed", actor: "system", source: "dev-seed" } as const;
const AT = new Date("2026-08-05T09:00:00.000Z");

/** A db seeded with 王小明 / 草房子 (C0001) via the shared helper. */
function seededDb() {
  const db = openDatabase(":memory:");
  seedPatronAndCopy(db, AT);
  return db;
}

describe("patron resolution queries", () => {
  it("findPatrons matches active patrons by name substring", () => {
    const db = seededDb();
    const found = findPatrons(db, { name: "王小" });
    expect(found).toHaveLength(1);
    expect(found[0]!.name).toBe("王小明");
    expect(found[0]!.isActive).toBe(true);
  });

  it("findPatrons excludes inactive patrons unless asked", () => {
    const db = seededDb();
    registerPatron(db, { name: "赵停用", isActive: false, ...DEV_SEED, at: AT });
    expect(findPatrons(db, { name: "赵" })).toHaveLength(0);
    expect(findPatrons(db, { name: "赵", includeInactive: true })).toHaveLength(1);
  });

  it("findPatrons returns empty when nothing matches", () => {
    expect(findPatrons(seededDb(), { name: "不存在" })).toEqual([]);
  });

  it("getPatron returns the patron or null", () => {
    const db = seededDb();
    const [patron] = findPatrons(db, { name: "王小明" });
    expect(getPatron(db, patron!.id)?.name).toBe("王小明");
    expect(getPatron(db, "no-such-id")).toBeNull();
  });
});

describe("catalog resolution queries", () => {
  it("findCatalogRecords matches by title and by author", () => {
    const db = seededDb();
    registerCatalogRecord(db, {
      title: "三体",
      author: "刘慈欣",
      isbn: "978-7-5366-9293-0",
      fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
      ...DEV_SEED,
      at: AT,
    });
    expect(findCatalogRecords(db, { title: "三体" })).toHaveLength(1);
    expect(findCatalogRecords(db, { author: "刘慈欣" })).toHaveLength(1);
    expect(findCatalogRecords(db, { title: "不存在的书" })).toEqual([]);
  });

  it("getCatalogRecord returns the record or null", () => {
    const db = seededDb();
    const [record] = findCatalogRecords(db, { title: "草房子" });
    expect(getCatalogRecord(db, record!.id)?.title).toBe("草房子");
    expect(getCatalogRecord(db, "no-such-id")).toBeNull();
  });
});

describe("copy resolution query", () => {
  it("getCopyByBarcode returns the copy or null", () => {
    const db = seededDb();
    const copy = getCopyByBarcode(db, "C0001");
    expect(copy?.barcode).toBe("C0001");
    expect(copy?.catalogRecordId).toBeTruthy();
    expect(getCopyByBarcode(db, "C9999")).toBeNull();
  });
});

describe("recordAuditEvent (orchestration seam)", () => {
  it("writes an explicit audit event with the given source and actor", () => {
    const db = seededDb();
    const event = recordAuditEvent(db, {
      action: "scan-barcode",
      actor: "ai-orchestrator",
      source: "ai",
      summary: "扫码 C0001",
      payload: { barcode: "C0001" },
      result: { ok: true },
      at: AT,
    });
    expect(event.action).toBe("scan-barcode");
    expect(event.source).toBe("ai");
    expect(event.actor).toBe("ai-orchestrator");
    const row = db.prepare("SELECT * FROM audit_events WHERE id = ?").get(event.id) as
      | { source: string; payload: string }
      | undefined;
    expect(row).toBeTruthy();
    expect(row!.source).toBe("ai");
    expect(JSON.parse(row!.payload).barcode).toBe("C0001");
  });
});
