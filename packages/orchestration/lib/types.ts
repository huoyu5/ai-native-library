import type { BorrowRejection, Loan, Result, ReturnOutcome, ReturnRejection } from "@library/domain";
import type { LlmCommandChoice } from "@library/shared";
import type Database from "better-sqlite3";

/**
 * Orchestration types: the session state, the events the turn loop emits, and
 * the outcomes commands report back. Semantics follow ADR 0002 / 0009 / 0010:
 * the LLM chooses from an allowlist, write identities come from resolution +
 * forced selection or physical scan, and every operation leaves a trail.
 */

/** A forced candidate selection the user must resolve before any mutation (ADR 0009). */
export interface PendingSelection {
  readonly kind: "patron" | "catalog-record";
  readonly candidates: readonly { id: string; label: string }[];
}

/**
 * Mutable state of one orchestration session — a chat + scanner conversation.
 * The turn loop mutates it through registered commands; scan() writes the
 * physical barcode identity (ADR 0014).
 */
export interface SessionState {
  pendingSelection: PendingSelection | null;
  resolvedPatronId: string | null;
  resolvedPatronName: string | null;
  pendingCatalogRecordId: string | null;
  pendingCatalogRecordTitle: string | null;
  scannedBarcode: string | null;
}

/** One structured step the turn loop executed, for the UI to render. */
export type TurnEvent =
  | {
      action: "resolve-patron";
      query: string;
      outcome: "single-hit" | "multi-candidate";
      patron?: { id: string; name: string };
      candidates?: readonly { id: string; label: string }[];
    }
  | {
      action: "resolve-catalog";
      query: string;
      outcome: "single-hit" | "multi-candidate";
      record?: { id: string; title: string; author: string };
      candidates?: readonly { id: string; label: string }[];
    }
  | {
      action: "choose-candidate";
      kind: "patron" | "catalog-record";
      candidate: { id: string; label: string };
    }
  | { action: "borrow"; result: Result<Loan, BorrowRejection> }
  | { action: "return-copy"; result: Result<ReturnOutcome, ReturnRejection> }
  | { action: "command-refused"; command: string; message: string }
  | { action: "command-unavailable"; command: string; reason: string; message: string };

/** Everything a registered command may read while it runs. */
export interface CommandRunContext {
  readonly session: SessionState;
  readonly db: Database.Database;
  readonly actor: string;
  readonly at: Date;
  /** The typed choice being executed — params live here (e.g. the query). */
  readonly choice: LlmCommandChoice;
}

/** What dispatch() needs besides the choice itself (the run adds the choice back). */
export type CommandDispatchContext = Omit<CommandRunContext, "choice">;

/** How the turn loop should treat an executed command's outcome. */
export type CommandNext =
  | { kind: "continue" }
  | { kind: "done" }
  | { kind: "candidates"; selection: PendingSelection }
  | { kind: "message"; text: string };

/** Outcome of dispatching one command choice. */
export type CommandOutcome =
  | { kind: "ok"; event: TurnEvent; next: CommandNext }
  | { kind: "refused"; command: string; message: string }
  | { kind: "unavailable"; command: string; reason: string; message: string }
  | { kind: "error"; reason: string; message: string };

/** Result of one human utterance processed by the turn loop. */
export type TurnResult =
  | { kind: "message"; text: string; events: readonly TurnEvent[] }
  | { kind: "candidates"; selection: PendingSelection; events: readonly TurnEvent[] }
  | { kind: "done"; events: readonly TurnEvent[] }
  | { kind: "error"; reason: string; message: string; events: readonly TurnEvent[] };

/** Result of a physical barcode scan (ADR 0014). */
export type ScanResult =
  | { kind: "ok"; barcode: string; catalogRecord: { id: string; title: string } | null }
  | { kind: "error"; reason: "copy-not-found" | "record-mismatch"; message: string };

/** Read-only view of the session, for the UI to render. */
export interface SessionSnapshot {
  resolvedPatron: { id: string; name: string } | null;
  pendingCatalogRecord: { id: string; title: string } | null;
  scannedBarcode: string | null;
}
