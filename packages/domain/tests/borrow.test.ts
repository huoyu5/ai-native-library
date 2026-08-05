import { describe, expect, it } from "vitest";
import { borrow, openDatabase, registerCatalogRecord, registerCopy, registerPatron } from "../index";
import { seedPatronAndCopy } from "./helpers";

describe("borrow", () => {
  it("lends an on-shelf copy to an active patron with a 14-day due snapshot", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");
    const { patron, copy } = seedPatronAndCopy(db, at);

    const result = borrow(db, {
      patronId: patron.id,
      barcode: copy.barcode,
      actor: "librarian-1",
      source: "api",
      at,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      const loan = result.value;
      expect(loan.patronId).toBe(patron.id);
      expect(loan.copyId).toBe(copy.id);
      expect(loan.borrowedAt).toBe(at.toISOString());
      // 到期日 = 借出日 + 14 自然日快照：8/5 借出 → 8/19 到期
      expect(loan.dueAt).toBe(new Date("2026-08-19T09:00:00+08:00").toISOString());
      expect(loan.returnedAt).toBeNull();
    }
  });

  it("snapshots the due date across a month boundary", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-01-25T09:00:00+08:00");
    const { patron, copy } = seedPatronAndCopy(db, at);

    const result = borrow(db, {
      patronId: patron.id,
      barcode: copy.barcode,
      actor: "librarian-1",
      source: "api",
      at,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      // 1/25 + 14 自然日 = 2/8（跨 1 月的 31 天）
      expect(result.value.dueAt).toBe(new Date("2026-02-08T09:00:00+08:00").toISOString());
    }
  });

  it("records an audit event for the loan", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");
    const { patron, copy } = seedPatronAndCopy(db, at);

    const result = borrow(db, {
      patronId: patron.id,
      barcode: copy.barcode,
      actor: "librarian-1",
      source: "api",
      at,
    });

    expect(result.ok).toBe(true);
    const loan = result.ok ? result.value : null;

    const event = db
      .prepare("SELECT * FROM audit_events WHERE action = 'borrow'")
      .get() as { actor: string; source: string; summary: string; payload: string; result: string } | undefined;

    expect(event).toBeDefined();
    expect(event!.actor).toBe("librarian-1");
    expect(event!.source).toBe("api");
    expect(event!.summary).toContain("王小明");
    expect(event!.summary).toContain("C0001");
    expect(JSON.parse(event!.payload)).toEqual({ patronId: patron.id, barcode: "C0001" });
    expect(JSON.parse(event!.result)).toEqual({ loanId: loan!.id, dueAt: loan!.dueAt });
  });

  describe("rejections", () => {
    it("rejects when the patron does not exist", () => {
      const db = openDatabase(":memory:");
      const at = new Date("2026-08-05T09:00:00+08:00");
      const { copy } = seedPatronAndCopy(db, at);

      const result = borrow(db, {
        patronId: "no-such-patron",
        barcode: copy.barcode,
        actor: "librarian-1",
        source: "api",
        at,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("patron-not-found");
    });

    it("rejects an inactive patron", () => {
      const db = openDatabase(":memory:");
      const at = new Date("2026-08-05T09:00:00+08:00");
      const { copy } = seedPatronAndCopy(db, at);
      const inactive = registerPatron(db, {
        name: "赵停用",
        isActive: false,
        provenance: "dev-seed",
        actor: "system",
        source: "dev-seed",
        at,
      });

      const result = borrow(db, {
        patronId: inactive.id,
        barcode: copy.barcode,
        actor: "librarian-1",
        source: "api",
        at,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe("patron-inactive");
        expect(result.message).toContain("赵停用");
      }
    });

    it("rejects a copy that is already out on loan", () => {
      const db = openDatabase(":memory:");
      const at = new Date("2026-08-05T09:00:00+08:00");
      const { patron, copy } = seedPatronAndCopy(db, at);

      const first = borrow(db, {
        patronId: patron.id,
        barcode: copy.barcode,
        actor: "librarian-1",
        source: "api",
        at,
      });
      expect(first.ok).toBe(true);

      const second = borrow(db, {
        patronId: patron.id,
        barcode: copy.barcode,
        actor: "librarian-1",
        source: "api",
        at,
      });

      expect(second.ok).toBe(false);
      if (!second.ok) expect(second.reason).toBe("copy-already-on-loan");
    });

    it("rejects a copy whose disposition is not on-shelf", () => {
      const db = openDatabase(":memory:");
      const at = new Date("2026-08-05T09:00:00+08:00");
      const { patron } = seedPatronAndCopy(db, at);
      const record = registerCatalogRecord(db, {
        title: "草房子",
        author: "曹文轩",
        isbn: "978-7-5334-4031-6",
        provenance: "dev-seed",
        fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
        actor: "system",
        source: "dev-seed",
        at,
      });
      const damaged = registerCopy(db, {
        barcode: "C0099",
        catalogRecordId: record.id,
        disposition: "damaged",
        provenance: "dev-seed",
        actor: "system",
        source: "dev-seed",
        at,
      });
      expect(damaged.ok).toBe(true);

      const result = borrow(db, {
        patronId: patron.id,
        barcode: "C0099",
        actor: "librarian-1",
        source: "api",
        at,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe("copy-not-on-shelf");
        expect(result.message).toContain("C0099");
      }
    });

    it("rejects an unknown barcode", () => {
      const db = openDatabase(":memory:");
      const at = new Date("2026-08-05T09:00:00+08:00");
      const { patron } = seedPatronAndCopy(db, at);

      const result = borrow(db, {
        patronId: patron.id,
        barcode: "NO-SUCH-COPY",
        actor: "librarian-1",
        source: "api",
        at,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("copy-not-found");
    });
  });
});
