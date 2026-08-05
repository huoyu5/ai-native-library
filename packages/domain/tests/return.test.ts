import { describe, expect, it } from "vitest";
import { borrow, openDatabase, returnCopy } from "../index";
import type { Loan } from "../index";
import { seedPatronAndCopy } from "./helpers";

/** Seeds one active patron + one on-shelf copy and lends it out. */
function seedLoanedOut(db: ReturnType<typeof openDatabase>, borrowedAt: Date): { loan: Loan } {
  const { patron } = seedPatronAndCopy(db, borrowedAt);
  const loan = borrow(db, {
    patronId: patron.id,
    barcode: "C0001",
    actor: "librarian-1",
    source: "api",
    at: borrowedAt,
  });
  if (!loan.ok) {
    throw new Error(`seed loan failed: ${loan.message}`);
  }
  return { loan: loan.value };
}

describe("returnCopy", () => {
  it("closes the open loan and records the return time", () => {
    const db = openDatabase(":memory:");
    const borrowedAt = new Date("2026-08-05T09:00:00+08:00");
    const returnedAt = new Date("2026-08-10T10:30:00+08:00");
    const { loan } = seedLoanedOut(db, borrowedAt);

    const result = returnCopy(db, {
      barcode: "C0001",
      actor: "librarian-1",
      source: "api",
      at: returnedAt,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.loan.id).toBe(loan.id);
      expect(result.value.loan.returnedAt).toBe(returnedAt.toISOString());
      expect(result.value.loan.dueAt).toBe(loan.dueAt); // snapshot untouched
      expect(result.value.overdueDays).toBeNull();
    }
  });

  it("makes the copy borrowable again after the return", () => {
    const db = openDatabase(":memory:");
    const borrowedAt = new Date("2026-08-05T09:00:00+08:00");
    const returnedAt = new Date("2026-08-10T10:30:00+08:00");
    const { patron } = seedPatronAndCopy(db, borrowedAt);
    const first = borrow(db, {
      patronId: patron.id,
      barcode: "C0001",
      actor: "librarian-1",
      source: "api",
      at: borrowedAt,
    });
    expect(first.ok).toBe(true);

    const returned = returnCopy(db, {
      barcode: "C0001",
      actor: "librarian-1",
      source: "api",
      at: returnedAt,
    });
    expect(returned.ok).toBe(true);

    const second = borrow(db, {
      patronId: patron.id,
      barcode: "C0001",
      actor: "librarian-1",
      source: "api",
      at: returnedAt,
    });

    expect(second.ok).toBe(true);
  });

  it("records an audit event for the return", () => {
    const db = openDatabase(":memory:");
    const borrowedAt = new Date("2026-08-05T09:00:00+08:00");
    const returnedAt = new Date("2026-08-10T10:30:00+08:00");
    const { loan } = seedLoanedOut(db, borrowedAt);

    const result = returnCopy(db, {
      barcode: "C0001",
      actor: "librarian-1",
      source: "api",
      at: returnedAt,
    });

    expect(result.ok).toBe(true);

    const event = db
      .prepare("SELECT * FROM audit_events WHERE action = 'return'")
      .get() as { actor: string; source: string; summary: string; payload: string; result: string } | undefined;

    expect(event).toBeDefined();
    expect(event!.actor).toBe("librarian-1");
    expect(event!.source).toBe("api");
    expect(event!.summary).toContain("C0001");
    expect(JSON.parse(event!.payload)).toEqual({ barcode: "C0001" });
    expect(JSON.parse(event!.result)).toEqual({ loanId: loan.id, overdueDays: null });
  });

  describe("overdue", () => {
    it("reports the overdue days when returned after the due date", () => {
      const db = openDatabase(":memory:");
      const borrowedAt = new Date("2026-08-05T09:00:00+08:00");
      const returnedAt = new Date("2026-08-25T10:00:00+08:00"); // due 8/19, 6 days late
      seedLoanedOut(db, borrowedAt);

      const result = returnCopy(db, {
        barcode: "C0001",
        actor: "librarian-1",
        source: "api",
        at: returnedAt,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.overdueDays).toBe(6);
      }
    });

    it("does not flag a return on the due date itself", () => {
      const db = openDatabase(":memory:");
      const borrowedAt = new Date("2026-08-05T09:00:00+08:00");
      const returnedAt = new Date("2026-08-19T18:00:00+08:00"); // due 8/19
      seedLoanedOut(db, borrowedAt);

      const result = returnCopy(db, {
        barcode: "C0001",
        actor: "librarian-1",
        source: "api",
        at: returnedAt,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.overdueDays).toBeNull();
      }
    });
  });

  describe("rejections", () => {
    it("rejects an unknown barcode", () => {
      const db = openDatabase(":memory:");
      const borrowedAt = new Date("2026-08-05T09:00:00+08:00");

      const result = returnCopy(db, {
        barcode: "NO-SUCH-COPY",
        actor: "librarian-1",
        source: "api",
        at: borrowedAt,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("copy-not-found");
    });

    it("rejects a barcode with no open loan and states the reason", () => {
      const db = openDatabase(":memory:");
      const at = new Date("2026-08-05T09:00:00+08:00");
      seedLoanedOut(db, at);
      const returned = returnCopy(db, {
        barcode: "C0001",
        actor: "librarian-1",
        source: "api",
        at,
      });
      expect(returned.ok).toBe(true);

      const again = returnCopy(db, {
        barcode: "C0001",
        actor: "librarian-1",
        source: "api",
        at,
      });

      expect(again.ok).toBe(false);
      if (!again.ok) {
        expect(again.reason).toBe("no-active-loan");
        expect(again.message).toContain("C0001");
      }
    });
  });
});
