import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { writeAuditEvent } from "./audit";
import { LOAN_PERIOD_DAYS, type CommandContext, type Loan, type Result } from "./types";

/** Input for {@link borrow}. */
export interface BorrowInput extends CommandContext {
  /** The Patron the copy is lent to (resolved upstream from identity input). */
  patronId: string;
  /**
   * Accession Barcode of the physical copy being lent — the identity of the
   * Copy comes from this physical scan (ADR 0014), never from guessing.
   */
  barcode: string;
}

export type BorrowRejection =
  | "patron-not-found"
  | "patron-inactive"
  | "copy-not-found"
  | "copy-not-on-shelf"
  | "copy-already-on-loan";

interface PatronRow {
  id: string;
  name: string;
  is_active: number;
}

interface CopyRow {
  id: string;
  barcode: string;
  catalog_record_id: string;
  disposition: string;
}

/**
 * Lends one Copy to one Patron. The Copy is identified by its Accession
 * Barcode (the scanned identity, ADR 0014); the due date is snapshotted as
 * the borrow date plus LOAN_PERIOD_DAYS calendar days (自然日, computed by
 * local calendar arithmetic — month boundaries included). Rejects an inactive
 * Patron, a Copy whose disposition is not 正常在馆, or a Copy already out on
 * loan. Writes an Audit Event for the mutation.
 */
export function borrow(
  db: Database.Database,
  input: BorrowInput,
): Result<Loan, BorrowRejection> {
  const at = input.at ?? new Date();
  const borrowedAt = at.toISOString();
  // 到期日 = 借出日 + 14 自然日快照：本地日历日算术（跨月安全），而非固定 24 小时时长。
  const due = new Date(at);
  due.setDate(due.getDate() + LOAN_PERIOD_DAYS);
  const dueAt = due.toISOString();
  const id = randomUUID();

  const run = db.transaction((): Result<Loan, BorrowRejection> => {
    const patron = db.prepare("SELECT id, name, is_active FROM patrons WHERE id = ?").get(input.patronId) as
      | PatronRow
      | undefined;
    if (patron === undefined) {
      return { ok: false, reason: "patron-not-found", message: `借阅读者 ${input.patronId} 不存在` };
    }
    if (patron.is_active === 0) {
      return { ok: false, reason: "patron-inactive", message: `借阅读者「${patron.name}」已停用，不能新增借阅` };
    }

    const copy = db.prepare("SELECT id, barcode, catalog_record_id, disposition FROM copies WHERE barcode = ?").get(input.barcode) as
      | CopyRow
      | undefined;
    if (copy === undefined) {
      return { ok: false, reason: "copy-not-found", message: `馆藏条码 ${input.barcode} 不存在` };
    }
    if (copy.disposition !== "on-shelf") {
      return {
        ok: false,
        reason: "copy-not-on-shelf",
        message: `条码 ${input.barcode} 当前处置状态为「${copy.disposition}」，不能外借`,
      };
    }

    const openLoan = db
      .prepare("SELECT id FROM loans WHERE copy_id = ? AND returned_at IS NULL")
      .get(copy.id);
    if (openLoan !== undefined) {
      return {
        ok: false,
        reason: "copy-already-on-loan",
        message: `条码 ${input.barcode} 已在借出中，归还前不能再次借出`,
      };
    }

    const createdAt = borrowedAt;
    db.prepare(
      `INSERT INTO loans (id, copy_id, patron_id, borrowed_at, due_at, returned_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    ).run(id, copy.id, input.patronId, borrowedAt, dueAt, createdAt);

    writeAuditEvent(
      db,
      input,
      "borrow",
      `借出「${input.barcode}」给「${patron.name}」，到期 ${dueAt}`,
      { patronId: input.patronId, barcode: input.barcode },
      { loanId: id, dueAt },
      at,
    );

    return {
      ok: true,
      value: {
        id,
        copyId: copy.id,
        patronId: input.patronId,
        borrowedAt,
        dueAt,
        returnedAt: null,
        createdAt,
      },
    };
  });

  return run();
}
