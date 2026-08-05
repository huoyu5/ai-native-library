// Entry point for @library/stub-llm — the package's public surface.
// Placeholder for the deterministic fake LLM that drives tests/CI.
// The real orchestration interface lands with the AI orchestration ticket.
export { createStubLlm, type StubLlm } from "./lib/stub";
