import type { LlmCommandName, LlmContext } from "@library/shared";
import type { SessionState } from "./types";

/** A fresh session: nothing resolved, nothing scanned. */
export function createSession(): SessionState {
  return {
    pendingSelection: null,
    resolvedPatronId: null,
    resolvedPatronName: null,
    pendingCatalogRecordId: null,
    pendingCatalogRecordTitle: null,
    scannedBarcode: null,
  };
}

/**
 * Projects the session state onto the LlmContext the LLM sees each turn, so
 * the model picks an allowed command without guessing state (ADR 0009).
 */
export function buildLlmContext(
  session: SessionState,
  userMessage: string,
  availableCommands: readonly LlmCommandName[],
): LlmContext {
  return {
    userMessage,
    pendingSelection:
      session.pendingSelection === null
        ? null
        : {
            kind: session.pendingSelection.kind,
            candidates: session.pendingSelection.candidates,
          },
    resolvedPatron:
      session.resolvedPatronId === null
        ? null
        : { id: session.resolvedPatronId, name: session.resolvedPatronName ?? "" },
    pendingCatalogRecord:
      session.pendingCatalogRecordId === null
        ? null
        : { id: session.pendingCatalogRecordId, title: session.pendingCatalogRecordTitle ?? "" },
    scannedBarcode: session.scannedBarcode,
    availableCommands,
  };
}
