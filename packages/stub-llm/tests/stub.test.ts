import { describe, expect, it } from "vitest";
// Tests exercise the package through its entry point — never lib/ directly.
import { createStubLlm } from "../index";

describe("@library/stub-llm", () => {
  it("creates a stub LLM", () => {
    expect(createStubLlm().name).toBe("stub-llm");
  });
});
