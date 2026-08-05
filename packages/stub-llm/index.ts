// Entry point for @library/stub-llm — the package's public surface.
// The deterministic fake LLM that drives tests/CI through the shared LlmPort
// seam (ADR 0009). The real OpenAI-compatible client lands with ticket #4.
export { createStubLlm } from "./lib/stub";
export type { CreateStubLlmOptions, StubLlm, StubLlmStep } from "./lib/stub";
