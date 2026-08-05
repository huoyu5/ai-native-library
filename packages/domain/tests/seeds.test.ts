import { describe, expect, it } from "vitest";
import { borrow, openDatabase, seedDevData } from "../index";

describe("seedDevData", () => {
  it("seeds patrons, catalog records and copies all marked as dev-seed", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    const result = seedDevData(db, { at });

    expect(result.seeded).toBe(true);
    if (!result.seeded) return;

    expect(result.patrons.length).toBeGreaterThanOrEqual(3);
    expect(result.catalogRecords.length).toBeGreaterThanOrEqual(2);
    expect(result.copies.length).toBeGreaterThanOrEqual(4);

    for (const patron of result.patrons) expect(patron.provenance).toBe("dev-seed");
    for (const record of result.catalogRecords) expect(record.provenance).toBe("dev-seed");
    for (const copy of result.copies) expect(copy.provenance).toBe("dev-seed");
  });

  it("includes an inactive patron and non-on-shelf copies so rejections are demonstrable", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    const result = seedDevData(db, { at });
    expect(result.seeded).toBe(true);
    if (!result.seeded) return;

    expect(result.patrons.some((p) => !p.isActive)).toBe(true);
    expect(result.copies.some((c) => c.disposition !== "on-shelf")).toBe(true);
  });

  it("writes every seeding mutation as an audit event with source dev-seed", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    seedDevData(db, { at });

    const events = db
      .prepare("SELECT action, source FROM audit_events")
      .all() as Array<{ action: string; source: string }>;
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      expect(event.source).toBe("dev-seed");
      expect(event.action).toMatch(/^register-/);
    }
  });

  it("lets a seeded active patron borrow a seeded on-shelf copy", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    const result = seedDevData(db, { at });
    expect(result.seeded).toBe(true);
    if (!result.seeded) return;

    const patron = result.patrons.find((p) => p.isActive)!;
    const copy = result.copies.find((c) => c.disposition === "on-shelf")!;

    const loan = borrow(db, {
      patronId: patron.id,
      barcode: copy.barcode,
      actor: "librarian-1",
      source: "api",
      at,
    });

    expect(loan.ok).toBe(true);
  });

  it("is a no-op on a database that already has data", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    seedDevData(db, { at });
    const second = seedDevData(db, { at });

    expect(second.seeded).toBe(false);
    const patronCount = db.prepare("SELECT COUNT(*) AS n FROM patrons").get() as { n: number };
    const copyCount = db.prepare("SELECT COUNT(*) AS n FROM copies").get() as { n: number };
    expect(patronCount.n).toBeGreaterThan(0);
    expect(copyCount.n).toBeGreaterThan(0);
  });
});
