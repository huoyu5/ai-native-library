/**
 * The LLM port contract shared by every participant in the AI orchestration
 * seam: the orchestration layer (consumer), the deterministic stub (tests/CI)
 * and the OpenAI-compatible client (ticket #4). ADR 0009 governs the shape:
 * the LLM may only choose from a pre-approved allowlist of typed commands and
 * may never fabricate write identities — Patron identity comes from resolution
 * + forced selection, Copy identity from a physical scan.
 */

/**
 * The canonical allowlist of commands an LLM may choose (ADR 0009). The
 * orchestration layer registers exactly these; the stub and the real client
 * both see the same names via LlmContext.availableCommands. Single source of
 * truth so the three sides cannot drift apart.
 */
export const LLM_ALLOWLIST = [
  "resolve-patron",
  "resolve-catalog",
  "choose-candidate",
  "borrow",
  "return-copy",
] as const;

/** A command name from the allowlist (ADR 0009). */
export type LlmCommandName = (typeof LLM_ALLOWLIST)[number];

/**
 * A typed command choice the LLM makes. Every variant carries only the
 * parameters its command needs; anything else is refused by the orchestrator.
 */
export type LlmCommandChoice =
  | { command: "resolve-patron"; query: string }
  | { command: "resolve-catalog"; query: string }
  | { command: "choose-candidate"; candidateId: string }
  | { command: "borrow" }
  | { command: "return-copy" };

/** One candidate in a forced-selection list (ADR 0009: the user must pick). */
export interface LlmCandidate {
  readonly id: string;
  readonly label: string;
}

/**
 * What the orchestration layer shows the LLM on each turn, so the model can
 * choose an allowed command (or talk to the user) without guessing state.
 */
export interface LlmContext {
  /** The human's latest utterance. */
  readonly userMessage: string;
  /**
   * A forced selection the system is waiting on. While set, the only
   * available command is "choose-candidate" — no mutation may proceed until
   * the write target is uniquely resolved (ADR 0009).
   */
  readonly pendingSelection:
    | { kind: "patron"; candidates: readonly LlmCandidate[] }
    | { kind: "catalog-record"; candidates: readonly LlmCandidate[] }
    | null;
  /** Patron resolved in this session, if any. */
  readonly resolvedPatron: { id: string; name: string } | null;
  /** Catalog record the session awaits a scanned copy of, if any. */
  readonly pendingCatalogRecord: { id: string; title: string } | null;
  /** Barcode most recently scanned into this session, if any. */
  readonly scannedBarcode: string | null;
  /** Allowlisted commands whose guards currently pass (ADR 0009). */
  readonly availableCommands: readonly LlmCommandName[];
}

/**
 * The LLM's reply to one turn: pick an allowlisted command, or talk to the
 * user (clarification / plain answer). The orchestrator relays messages and
 * executes commands.
 */
export type LlmReply =
  | { kind: "command"; choice: LlmCommandChoice }
  | { kind: "message"; text: string };

/**
 * The port the orchestration layer talks to. Implemented by the deterministic
 * stub for tests/CI and by the OpenAI-compatible client for the demo (ticket
 * #4). Both sit behind this same seam, so the orchestrator never changes.
 */
export interface LlmPort {
  readonly name: string;
  /** Returns one reply for the given turn context. */
  complete(context: LlmContext): Promise<LlmReply>;
}
