import { describe, expect, expectTypeOf, it } from "vitest";
// Tests exercise the package through its entry point — never lib/ directly.
import {
  LLM_ALLOWLIST,
  type LlmCommandChoice,
  type LlmContext,
  type LlmPort,
  type LlmReply,
} from "../index";

describe("@library/shared LLM port contract", () => {
  it("lists the allowlisted commands exactly once, in canonical order", () => {
    expect(LLM_ALLOWLIST).toEqual([
      "resolve-patron",
      "resolve-catalog",
      "choose-candidate",
      "borrow",
      "return-copy",
    ]);
  });

  it("shapes every allowlisted command choice with its declared params", () => {
    const choices: LlmCommandChoice[] = [
      { command: "resolve-patron", query: "张三" },
      { command: "resolve-catalog", query: "三体" },
      { command: "choose-candidate", candidateId: "p-1" },
      { command: "borrow" },
      { command: "return-copy" },
    ];
    for (const choice of choices) {
      expect(typeof choice.command).toBe("string");
    }
    expect(LLM_ALLOWLIST).toContain(choices[0]!.command);
  });

  it("rejects commands outside the allowlist at the type level", () => {
    // Negative type test: the union only admits allowlisted names — a
    // "drop-database" choice must NOT match the LlmCommandChoice union.
    expectTypeOf<LlmCommandChoice>().not.toMatchTypeOf<{ command: "drop-database" }>();
  });

  it("discriminates replies on `kind`: command or message", () => {
    const replies: LlmReply[] = [
      { kind: "command", choice: { command: "borrow" } },
      { kind: "message", text: "请扫描《三体》的册条码" },
    ];
    expect(replies[0]!.kind).toBe("command");
    expect(replies[1]!.kind).toBe("message");
    expectTypeOf<LlmReply>().not.toMatchTypeOf<{ kind: "tool-call" }>();
  });

  it("accepts a well-formed LlmContext", () => {
    const context: LlmContext = {
      userMessage: "给张三借《三体》",
      pendingSelection: {
        kind: "patron",
        candidates: [{ id: "p-1", label: "王小明" }],
      },
      resolvedPatron: null,
      pendingCatalogRecord: { id: "c-1", title: "三体" },
      scannedBarcode: "C0009",
      availableCommands: ["choose-candidate"],
    };
    expect(context.availableCommands).toContain("choose-candidate");
    // The context's command list is typed against the same allowlist.
    expectTypeOf<LlmContext["availableCommands"]>().toMatchTypeOf<
      readonly LlmCommandChoice["command"][]
    >();
  });

  it("accepts any implementation of the LlmPort seam", () => {
    const stub: LlmPort = {
      name: "stub",
      complete: async () => ({ kind: "message", text: "完成" }),
    };
    expect(stub.name).toBe("stub");
    expectTypeOf<LlmPort["complete"]>().toEqualTypeOf<
      (context: LlmContext) => Promise<LlmReply>
    >();
  });
});
