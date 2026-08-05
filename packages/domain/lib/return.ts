import type Database from "better-sqlite3";
import { writeAuditEvent } from "./audit";
import type { CommandContext, Loan, Result } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Input for {@link returnCopy}. */
export interface ReturnCopyInput extends CommandContext {
  /** Accession Barcode of the physical copy being returned (the scan input). */
  barcode: string;
}

export type ReturnRejection = "copy-not-found" | "no-active-loan";

/** Outcome of a successful return; overdueDays is set only when overdue. */
export interface ReturnOutcome {
  loan: Loan;
  overdueDays: number | null;
}

interface CopyRow {
  id: string;
}

interface LoanRow {
  id: string;
  copy_id: string;
  patron_id: string;
  borrowed_at: string;
  due_at: string;
  returned_at: string | null;
  created_at: string;
}

/** The calendar day of a timestamp, in the server's local timezone. */
function startOfLocalDay(iso: string): Date {
  const d = new Date(iso);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Whole calendar days from `due` to `returned`, or null when `returned` is not
 * later than `due`. Returning on the due date itself is not overdue.
 */
function overdueDaysBetween(dueAt: string, returnedAt: string): number | null {
  const days = Math.round((startOfLocalDay(returnedAt).getTime() - startOfLocalDay(dueAt).getTime()) / DAY_MS);
  return days > 0 ? days : null;
}

function toLoan(row: LoanRow): Loan {
  return {
    id: row.id,
    copyId: row.copy_id,
    patronId: row.patron_id,
    borrowedAt: row.borrowed_at,
    dueAt: row.due_at,
    returnedAt: row.returned_at,
    createdAt: row.created_at,
  };
}

/**
 * Returns a Copy by closing its open Loan and recording the return time. A
 * barcode with no open loan is rejected with a reason. An overdue return
 * reports the number of overdue calendar days (逾期天数提示); no fine or other
 * money debt is involved (CONTEXT.md Overdue Loan). Writes an Audit Event.
 */
export function returnCopy(
  db: Database.Database,
  input: ReturnCopyInput,
): Result<ReturnOutcome, ReturnRejection> {
  const at = input.at ?? new Date();
  const returnedAt = at.toISOString();

  const run = db.transaction((): Result<ReturnOutcome, ReturnRejection> => {
    const copy = db.prepare("SELECT id FROM copies WHERE barcode = ?").get(input.barcode) as CopyRow | undefined;
    if (copy === undefined) {
      return { ok: false, reason: "copy-not-found", message: `馆藏条码 ${input.barcode} 不存在` };
    }

    const openLoan = db
      .prepare("SELECT * FROM loans WHERE copy_id = ? AND returned_at IS NULL")
      .get(copy.id) as LoanRow | undefined;
    if (openLoan === undefined) {
      return {
        ok: false,
        reason: "no-active-loan",
        message: `条码 ${input.barcode} 当前没有在借中的借阅，无需归还`,
      };
    }

    db.prepare("UPDATE loans SET returned_at = ? WHERE id = ?").run(returnedAt, openLoan.id);

    const overdueDays = overdueDaysBetween(openLoan.due_at, returnedAt);

    writeAuditEvent(
      db,
      input,
      "return",
      overdueDays === null
        ? `归还条码 ${input.barcode}`
        : `归还条码 ${input.barcode}，逾期 ${overdueDays} 天`,
      { barcode: input.barcode },
      { loanId: openLoan.id, overdueDays },
      at,
    );

    return {
      ok: true,
      value: {
        loan: { ...toLoan(openLoan), returnedAt },
        overdueDays,
      },
    };
  });

  return run();
}
