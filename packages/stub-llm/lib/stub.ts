/**
 * Placeholder stub LLM.
 *
 * The AI orchestration ticket turns this into a scriptable fake that returns
 * preset command choices, so every branch of the borrow/return flow can be
 * asserted deterministically. For now it only proves the package shape.
 */
export interface StubLlm {
  readonly name: "stub-llm";
}

export function createStubLlm(): StubLlm {
  return { name: "stub-llm" };
}
