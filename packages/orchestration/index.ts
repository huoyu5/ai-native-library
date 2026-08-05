// Entry point for @library/orchestration — the public surface of the AI
// orchestration layer (ADR 0002 / 0009): the allowlist command registry and
// the turn-loop orchestrator that drives the borrow/return flow. Implementation
// lives in lib/ and is not importable from outside.
export { createCommandRegistry } from "./lib/registry";
export { createOrchestrator } from "./lib/turn";
export type { CommandRegistry, RegisteredCommand } from "./lib/registry";
export type {
  CommandDispatchContext,
  CommandNext,
  CommandOutcome,
  CommandRunContext,
  PendingSelection,
  ScanResult,
  SessionSnapshot,
  SessionState,
  TurnEvent,
  TurnResult,
} from "./lib/types";
export type { CreateOrchestratorOptions, Orchestrator } from "./lib/turn";
