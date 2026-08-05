import { describe, expect, expectTypeOf, it } from "vitest";
import type { LlmContext, LlmPort } from "@library/shared";
// Tests exercise the package through its entry point — never lib/ directly.
import { createStubLlm, type StubLlm } from "../index";

const BASE_CONTEXT = {
  userMessage: "给张三借书",
  pendingSelection: null,
  resolvedPatron: null,
  pendingCatalogRecord: null,
  scannedBarcode: null,
  availableCommands: ["resolve-patron", "resolve-catalog"],
} as const;

describe("@library/stub-llm", () => {
  it("creates a stub LLM", () => {
    expect(createStubLlm().name).toBe("stub-llm");
  });

  it("implements the shared LlmPort seam", () => {
    const stub: LlmPort = createStubLlm();
    expect(stub.name).toBe("stub-llm");
    expectTypeOf<ReturnType<typeof createStubLlm>>().toMatchTypeOf<LlmPort>();
  });

  it("returns scripted command choices in order", async () => {
    const stub = createStubLlm({
      script: [
        () => ({ kind: "command", choice: { command: "resolve-patron", query: "张三" } }),
        () => ({ kind: "command", choice: { command: "borrow" } }),
      ],
    });
    const first = await stub.complete(BASE_CONTEXT);
    const second = await stub.complete(BASE_CONTEXT);
    expect(first).toEqual({ kind: "command", choice: { command: "resolve-patron", query: "张三" } });
    expect(second).toEqual({ kind: "command", choice: { command: "borrow" } });
    expect(stub.turns).toBe(2);
  });

  it("lets a step decide from the context it sees", async () => {
    const stub = createStubLlm({
      script: [
        (context: LlmContext) =>
          context.pendingSelection !== null
            ? {
                kind: "command",
                choice: {
                  command: "choose-candidate",
                  candidateId: context.pendingSelection.candidates[0]!.id,
                },
              }
            : { kind: "message", text: "请扫码" },
      ],
    });
    const reply = await stub.complete({
      ...BASE_CONTEXT,
      pendingSelection: { kind: "patron", candidates: [{ id: "p-1", label: "王小明" }] },
      availableCommands: ["choose-candidate"],
    });
    expect(reply).toEqual({
      kind: "command",
      choice: { command: "choose-candidate", candidateId: "p-1" },
    });
  });

  it("falls back when the script is exhausted", async () => {
    const stub = createStubLlm({ script: [() => ({ kind: "message", text: "第一步" })] });
    await stub.complete(BASE_CONTEXT);
    const second = await stub.complete(BASE_CONTEXT);
    expect(second).toEqual({ kind: "message", text: "（stub）完成" });
  });

  it("exposes every turn context to the onTurn observer", async () => {
    const seen: string[] = [];
    const stub = createStubLlm({
      script: [
        () => ({ kind: "message", text: "一" }),
        () => ({ kind: "message", text: "二" }),
      ],
      onTurn: (context) => {
        seen.push(context.userMessage);
      },
    });
    await stub.complete({ ...BASE_CONTEXT, userMessage: "借书" });
    await stub.complete({ ...BASE_CONTEXT, userMessage: "还书" });
    expect(seen).toEqual(["借书", "还书"]);
  });

  it("returns a StubLlm that reports its own type name", () => {
    const stub: StubLlm = createStubLlm();
    expect(stub.name).toBe("stub-llm");
  });
});
