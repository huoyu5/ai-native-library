// Entry point for @library/shared — the package's public surface.
// Implementation lives in lib/ and is not importable from outside.
export { SERVICE_NAME, type HealthStatus } from "./lib/meta";
export { LLM_ALLOWLIST } from "./lib/llm";
export type {
  LlmCandidate,
  LlmCommandChoice,
  LlmCommandName,
  LlmContext,
  LlmPort,
  LlmReply,
} from "./lib/llm";
