import { describe, expect, it } from "vitest";
import { openDatabase } from "@library/domain";
import type { LlmCommandChoice } from "@library/shared";
// Tests exercise the package through its entry point — never lib/ directly.
import {
  createCommandRegistry,
  type CommandDispatchContext,
  type SessionState,
} from "../index";

const AT = new Date("2026-08-05T09:00:00.000Z");

function emptySession(): SessionState {
  return {
    pendingSelection: null,
    resolvedPatronId: null,
    resolvedPatronName: null,
    pendingCatalogRecordId: null,
    pendingCatalogRecordTitle: null,
    scannedBarcode: null,
  };
}

function runCtx(): CommandDispatchContext {
  return { session: emptySession(), db: openDatabase(":memory:"), actor: "test", at: AT };
}

const okEvent = { action: "resolve-patron", query: "张三", outcome: "single-hit" } as const;

const okRun = () => ({
  kind: "ok" as const,
  event: okEvent,
  next: { kind: "continue" as const },
});

const resolvePatronChoice = { command: "resolve-patron", query: "张三" } satisfies LlmCommandChoice;

describe("command registry — the allowlist (AC1)", () => {
  it("accepts a registered command and looks it up", () => {
    const registry = createCommandRegistry();
    registry.register("resolve-patron", { guard: () => true, run: okRun });
    expect(registry.lookup("resolve-patron")).toBeDefined();
    expect(registry.lookup("borrow")).toBeUndefined();
  });

  it("rejects duplicate registrations", () => {
    const registry = createCommandRegistry();
    registry.register("borrow", { guard: () => true, run: okRun });
    expect(() => registry.register("borrow", { guard: () => true, run: okRun })).toThrow(
      /已注册，白名单不允许重复/,
    );
  });

  it("refuses a command that was never registered (AC1: 只能调用白名单内的命令)", () => {
    const registry = createCommandRegistry();
    registry.register("borrow", { guard: () => true, run: okRun });
    const outcome = registry.dispatch(resolvePatronChoice, runCtx());
    expect(outcome.kind).toBe("refused");
  });

  it("blocks a registered command whose guard fails (ADR 0009)", () => {
    const registry = createCommandRegistry();
    registry.register("borrow", {
      guard: (s) => s.resolvedPatronId !== null && s.scannedBarcode !== null,
      run: okRun,
    });
    const outcome = registry.dispatch({ command: "borrow" }, runCtx());
    expect(outcome.kind).toBe("unavailable");
  });

  it("runs a registered command whose guard passes", () => {
    const registry = createCommandRegistry();
    registry.register("borrow", { guard: () => true, run: okRun });
    const outcome = registry.dispatch({ command: "borrow" }, runCtx());
    expect(outcome).toMatchObject({ kind: "ok", event: okEvent });
  });

  it("lists only the commands whose guards currently pass", () => {
    const registry = createCommandRegistry();
    registry.register("resolve-patron", { guard: () => true, run: okRun });
    registry.register("choose-candidate", {
      guard: (s) => s.pendingSelection !== null,
      run: okRun,
    });
    registry.register("borrow", {
      guard: (s) => s.resolvedPatronId !== null && s.scannedBarcode !== null,
      run: okRun,
    });
    const session = emptySession();
    expect(registry.available(session)).toEqual(["resolve-patron"]);
    session.pendingSelection = { kind: "patron", candidates: [{ id: "p-1", label: "王小明" }] };
    expect(registry.available(session)).toEqual(["resolve-patron", "choose-candidate"]);
    session.pendingSelection = null;
    session.resolvedPatronId = "p-1";
    session.scannedBarcode = "C0001";
    expect(registry.available(session)).toEqual(["resolve-patron", "borrow"]);
  });
});
