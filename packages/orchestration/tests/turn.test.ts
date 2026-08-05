import { describe, expect, it } from "vitest";
import { openDatabase, registerPatron, seedDevData } from "@library/domain";
import type { LlmCommandChoice } from "@library/shared";
import { createStubLlm, type StubLlmStep } from "@library/stub-llm";
// Tests exercise the package through its entry point — never lib/ directly.
import { createOrchestrator, type Orchestrator } from "../index";

const AT = new Date("2026-08-05T09:00:00.000Z");
const DEV_SEED = { provenance: "dev-seed", actor: "system", source: "dev-seed" } as const;

const msg = (text: string): StubLlmStep => () => ({ kind: "message", text });
const cmd = (choice: LlmCommandChoice): StubLlmStep => () => ({ kind: "command", choice });

function seededDb() {
  const db = openDatabase(":memory:");
  seedDevData(db, { at: AT });
  return db;
}

/** Fresh db + orchestrator whose stub plays `script` across turns. */
function setup(script: StubLlmStep[]) {
  const db = seededDb();
  const llm = createStubLlm({ script });
  const orch = createOrchestrator({ db, llm, actor: "ai-orchestrator", at: () => AT });
  return { db, orch };
}

describe("orchestrator — patron resolution (AC2)", () => {
  it("resolves a single-candidate patron directly", async () => {
    const { orch } = setup([
      cmd({ command: "resolve-patron", query: "王小明" }),
      msg("已找到"),
    ]);
    const result = await orch.turn("给王小明借书");
    expect(result.kind).toBe("message");
    expect(orch.snapshot().resolvedPatron?.name).toBe("王小明");
    const event = result.kind === "message" ? result.events[0] : null;
    expect(event).toMatchObject({ action: "resolve-patron", outcome: "single-hit" });
  });

  it("returns a candidate list on multi-candidate resolution", async () => {
    const db = seededDb();
    registerPatron(db, { name: "王大明", isActive: true, ...DEV_SEED, at: AT });
    const orch = createOrchestrator({
      db,
      llm: createStubLlm({ script: [cmd({ command: "resolve-patron", query: "王" })] }),
      actor: "ai-orchestrator",
      at: () => AT,
    });
    const result = await orch.turn("给王大明借书");
    expect(result.kind).toBe("candidates");
    if (result.kind === "candidates") {
      expect(result.selection.kind).toBe("patron");
      expect(result.selection.candidates.map((c) => c.label)).toEqual(["王大明", "王小明"]);
    }
    expect(orch.snapshot().resolvedPatron).toBeNull();
  });

  it("blocks mutations until the forced selection is resolved (AC2)", async () => {
    const db = seededDb();
    registerPatron(db, { name: "王大明", isActive: true, ...DEV_SEED, at: AT });
    const orch = createOrchestrator({
      db,
      llm: createStubLlm({
        script: [
          cmd({ command: "resolve-patron", query: "王" }),
          cmd({ command: "borrow" }),
        ],
      }),
      actor: "ai-orchestrator",
      at: () => AT,
    });
    const first = await orch.turn("给王大明借书");
    expect(first.kind).toBe("candidates");
    const blocked = await orch.turn("继续");
    expect(blocked).toMatchObject({ kind: "error", reason: "command-unavailable" });
  });

  it("applies the chosen candidate and continues (AC2)", async () => {
    const db = seededDb();
    registerPatron(db, { name: "王大明", isActive: true, ...DEV_SEED, at: AT });
    const orch = createOrchestrator({
      db,
      llm: createStubLlm({
        script: [
          cmd({ command: "resolve-patron", query: "王" }),
          (ctx) =>
            ctx.pendingSelection !== null
              ? { kind: "command", choice: { command: "choose-candidate", candidateId: ctx.pendingSelection.candidates[0]!.id } }
              : { kind: "message", text: "无候选" },
          msg("已选择"),
        ],
      }),
      actor: "ai-orchestrator",
      at: () => AT,
    });
    const first = await orch.turn("给王大明借书");
    expect(first.kind).toBe("candidates");
    const second = await orch.turn("选第一个");
    expect(second.kind).toBe("message");
    expect(orch.snapshot().resolvedPatron?.name).toBe("王大明");
  });

  it("rejects a choose-candidate outside the pending list", async () => {
    const db = seededDb();
    registerPatron(db, { name: "王大明", isActive: true, ...DEV_SEED, at: AT });
    const orch = createOrchestrator({
      db,
      llm: createStubLlm({
        script: [
          cmd({ command: "resolve-patron", query: "王" }),
          cmd({ command: "choose-candidate", candidateId: "no-such-id" }),
        ],
      }),
      actor: "ai-orchestrator",
      at: () => AT,
    });
    await orch.turn("借书");
    const result = await orch.turn("选这个");
    expect(result).toMatchObject({ kind: "error", reason: "candidate-not-found" });
  });

  it("cannot resolve an inactive patron (domain rule not bypassed)", async () => {
    const { orch } = setup([cmd({ command: "resolve-patron", query: "赵停用" })]);
    const result = await orch.turn("给赵停用借书");
    expect(result).toMatchObject({ kind: "error", reason: "patron-not-found" });
  });
});

describe("orchestrator — catalog resolution and scan guidance (AC3)", () => {
  it("resolves natural language to a catalog record and prompts a scan", async () => {
    const { orch } = setup([cmd({ command: "resolve-catalog", query: "三体" })]);
    const result = await orch.turn("借《三体》");
    expect(result.kind).toBe("message");
    if (result.kind === "message") {
      expect(result.text).toContain("请扫描");
      expect(result.text).toContain("三体");
    }
    expect(orch.snapshot().pendingCatalogRecord?.title).toBe("三体");
  });

  it("rejects a scan of a copy that does not belong to the pending record", async () => {
    const { orch } = setup([cmd({ command: "resolve-catalog", query: "三体" })]);
    await orch.turn("借《三体》");
    const wrong = orch.scan("C0001"); // 草房子's copy
    expect(wrong).toMatchObject({ kind: "error", reason: "record-mismatch" });
    const unknown = orch.scan("C9999");
    expect(unknown).toMatchObject({ kind: "error", reason: "copy-not-found" });
    expect(orch.snapshot().scannedBarcode).toBeNull();
  });

  it("accepts a scan of the pending record's copy", async () => {
    const { orch } = setup([cmd({ command: "resolve-catalog", query: "三体" })]);
    await orch.turn("借《三体》");
    const scan = orch.scan("C0006");
    expect(scan).toMatchObject({ kind: "ok", barcode: "C0006" });
    expect(orch.snapshot().scannedBarcode).toBe("C0006");
  });
});

describe("orchestrator — borrow/return through domain rules (AC4)", () => {
  it("borrows a scanned copy end to end, auditing source=ai (AC4/AC6)", async () => {
    const db = seededDb();
    const orch = createOrchestrator({
      db,
      llm: createStubLlm({
        script: [
          cmd({ command: "resolve-patron", query: "王小明" }),
          cmd({ command: "resolve-catalog", query: "三体" }),
          cmd({ command: "borrow" }),
        ],
      }),
      actor: "ai-orchestrator",
      at: () => AT,
    });
    const turn1 = await orch.turn("给王小明借《三体》");
    expect(turn1.kind).toBe("message"); // 请扫描《三体》的册条码

    const scan = orch.scan("C0006");
    expect(scan.kind).toBe("ok");

    const turn2 = await orch.turn("已扫码");
    expect(turn2.kind).toBe("done");
    const borrowEvent = turn2.kind === "done" ? turn2.events.at(-1) : null;
    expect(borrowEvent).toMatchObject({ action: "borrow" });
    if (borrowEvent?.action === "borrow" && borrowEvent.result.ok) {
      expect(borrowEvent.result.value.patronId).toBe(orch.snapshot().resolvedPatron?.id);
      expect(borrowEvent.result.value.dueAt).toBe("2026-08-19T09:00:00.000Z"); // +14 自然日
    }
    // 成功借出后扫码身份清空（册已借出）
    expect(orch.snapshot().scannedBarcode).toBeNull();

    // AC6: 编排操作留下的审计事件都标记为 AI 代办
    const borrowAudit = db
      .prepare("SELECT action, source, actor FROM audit_events WHERE action = 'borrow'")
      .get() as { action: string; source: string; actor: string } | undefined;
    expect(borrowAudit).toMatchObject({ action: "borrow", source: "ai", actor: "ai-orchestrator" });
    const scanAudit = db
      .prepare("SELECT action, source FROM audit_events WHERE action = 'scan-barcode'")
      .get() as { action: string; source: string } | undefined;
    expect(scanAudit).toMatchObject({ action: "scan-barcode", source: "ai" });
  });

  it("rejects borrowing a copy that is already on loan", async () => {
    const { db, orch } = setup([
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-catalog", query: "三体" }),
      cmd({ command: "borrow" }),
      cmd({ command: "borrow" }),
    ]);
    await orch.turn("给王小明借《三体》");
    orch.scan("C0006");
    const first = await orch.turn("已扫码");
    expect(first.kind).toBe("done");

    orch.scan("C0006"); // 同一会话再次扫码同一册
    const second = await orch.turn("再借一次");
    expect(second.kind).toBe("done");
    const event = second.kind === "done" ? second.events.at(-1) : null;
    if (event?.action === "borrow") {
      expect(event.result).toMatchObject({ ok: false, reason: "copy-already-on-loan" });
    }
  });

  it("rejects borrowing a damaged copy (disposition rule not bypassed)", async () => {
    const { orch } = setup([
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-catalog", query: "草房子" }),
      cmd({ command: "borrow" }),
    ]);
    await orch.turn("借《草房子》");
    orch.scan("C0002"); // damaged copy
    const result = await orch.turn("已扫码");
    expect(result.kind).toBe("done");
    const event = result.kind === "done" ? result.events.at(-1) : null;
    if (event?.action === "borrow") {
      expect(event.result).toMatchObject({ ok: false, reason: "copy-not-on-shelf" });
    }
  });

  it("cannot return before a scan, and rejects a copy with no active loan", async () => {
    const { orch } = setup([cmd({ command: "return-copy" }), cmd({ command: "return-copy" })]);
    const noScan = await orch.turn("还书");
    expect(noScan).toMatchObject({ kind: "error", reason: "command-unavailable" });

    orch.scan("C0001"); // on-shelf, never borrowed
    const noLoan = await orch.turn("还书");
    expect(noLoan.kind).toBe("done");
    const event = noLoan.kind === "done" ? noLoan.events.at(-1) : null;
    if (event?.action === "return-copy") {
      expect(event.result).toMatchObject({ ok: false, reason: "no-active-loan" });
    }
  });

  it("returns a borrowed copy with a structured outcome", async () => {
    const { orch } = setup([
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-catalog", query: "草房子" }),
      cmd({ command: "borrow" }),
      cmd({ command: "return-copy" }),
    ]);
    await orch.turn("给王小明借《草房子》");
    orch.scan("C0001");
    const borrowed = await orch.turn("已扫码");
    expect(borrowed.kind).toBe("done");

    orch.scan("C0001"); // 再次扫码同一册（归还）
    const returned = await orch.turn("已扫码");
    expect(returned.kind).toBe("done");
    const event = returned.kind === "done" ? returned.events.at(-1) : null;
    if (event?.action === "return-copy" && event.result.ok) {
      expect(event.result.value.loan.returnedAt).not.toBeNull();
      expect(event.result.value.overdueDays).toBeNull(); // 当日归还，不逾期
    }
    expect(orch.snapshot().scannedBarcode).toBeNull();
  });
});

describe("orchestrator — turn loop safety", () => {
  it("stops a looping LLM at the turn cap", async () => {
    const { orch } = setup([
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
      cmd({ command: "resolve-patron", query: "王小明" }),
    ]);
    const result = await orch.turn("借书");
    expect(result).toMatchObject({ kind: "error", reason: "turn-limit" });
  });
});
