import type Database from "better-sqlite3";
import {
  borrow as domainBorrow,
  findCatalogRecords,
  findPatrons,
  getCatalogRecord,
  getCopyByBarcode,
  recordAuditEvent,
  returnCopy as domainReturnCopy,
} from "@library/domain";
import type { LlmCommandChoice, LlmCommandName, LlmPort } from "@library/shared";
import { createCommandRegistry } from "./registry";
import { buildLlmContext, createSession } from "./session";
import type {
  CommandOutcome,
  CommandRunContext,
  ScanResult,
  SessionSnapshot,
  TurnEvent,
  TurnResult,
} from "./types";

export interface CreateOrchestratorOptions {
  /** The SQLite database the domain commands operate on. */
  db: Database.Database;
  /** The LLM behind the shared port seam (stub for tests, real client later). */
  llm: LlmPort;
  /** Actor recorded on AI-orchestrated audit events (ADR 0006 anchor). */
  actor?: string;
  /** Clock for deterministic tests; defaults to the real now. */
  at?: () => Date;
}

/** The AI orchestration layer — the single entry point of the borrow/return flow. */
export interface Orchestrator {
  /** One human utterance: runs LLM turns until a message, result or guard stop. */
  turn(message: string): Promise<TurnResult>;
  /** A physical barcode scan event (ADR 0014); may prompt or record identity. */
  scan(barcode: string): ScanResult;
  /** Read-only session view for the UI. */
  snapshot(): SessionSnapshot;
}

/** Safety cap so a looping LLM cannot spin forever inside one turn. */
const MAX_LLM_TURNS = 10;

/**
 * Narrows the executed choice to the registered command's variant. Invariant:
 * the registry dispatches by choice.command, so the choice always matches. The
 * runtime check backs the assertion (the Map erases the per-command generic).
 */
function choiceOf<C extends LlmCommandName>(
  ctx: CommandRunContext,
  command: C,
): Extract<LlmCommandChoice, { command: C }> {
  if (ctx.choice.command !== command) {
    throw new Error(`命令不匹配：期望「${command}」，实际「${ctx.choice.command}」`);
  }
  return ctx.choice as Extract<LlmCommandChoice, { command: C }>;
}

export function createOrchestrator(options: CreateOrchestratorOptions): Orchestrator {
  const { db, llm } = options;
  const actor = options.actor ?? "ai-orchestrator";
  const clock = options.at ?? (() => new Date());
  const session = createSession();
  const registry = createCommandRegistry();

  // --- the allowlist (AC1 / ADR 0009): guards gate availability, runs mutate. ---

  registry.register("resolve-patron", {
    guard: () => true,
    run: (ctx) => {
      const { query } = choiceOf(ctx, "resolve-patron");
      const patrons = findPatrons(ctx.db, { name: query });
      const patron = patrons[0];
      if (patron === undefined) {
        return {
          kind: "error",
          reason: "patron-not-found",
          message: `未找到名字含「${query}」的借阅读者`,
        };
      }
      if (patrons.length === 1) {
        ctx.session.resolvedPatronId = patron.id;
        ctx.session.resolvedPatronName = patron.name;
        return {
          kind: "ok",
          event: {
            action: "resolve-patron",
            query,
            outcome: "single-hit",
            patron: { id: patron.id, name: patron.name },
          },
          next: { kind: "continue" },
        };
      }
      const candidates = patrons.map((patron) => ({ id: patron.id, label: patron.name }));
      ctx.session.pendingSelection = { kind: "patron", candidates };
      return {
        kind: "ok",
        event: { action: "resolve-patron", query, outcome: "multi-candidate", candidates },
        next: { kind: "candidates", selection: { kind: "patron", candidates } },
      };
    },
  });

  registry.register("resolve-catalog", {
    guard: () => true,
    run: (ctx) => {
      const { query } = choiceOf(ctx, "resolve-catalog");
      const records = findCatalogRecords(ctx.db, { title: query });
      const record = records[0];
      if (record === undefined) {
        return {
          kind: "error",
          reason: "catalog-not-found",
          message: `未找到题名含「${query}」的书目`,
        };
      }
      if (records.length === 1) {
        ctx.session.pendingCatalogRecordId = record.id;
        ctx.session.pendingCatalogRecordTitle = record.title;
        return {
          kind: "ok",
          event: {
            action: "resolve-catalog",
            query,
            outcome: "single-hit",
            record: { id: record.id, title: record.title, author: record.author },
          },
          // AC3: 自然语言只定位到书目，系统返回扫码引导定册。
          next: { kind: "message", text: `请扫描《${record.title}》的册条码` },
        };
      }
      const candidates = records.map((record) => ({
        id: record.id,
        label: `${record.title}（${record.author}）`,
      }));
      ctx.session.pendingSelection = { kind: "catalog-record", candidates };
      return {
        kind: "ok",
        event: { action: "resolve-catalog", query, outcome: "multi-candidate", candidates },
        next: { kind: "candidates", selection: { kind: "catalog-record", candidates } },
      };
    },
  });

  registry.register("choose-candidate", {
    guard: (s) => s.pendingSelection !== null,
    run: (ctx) => {
      const { candidateId } = choiceOf(ctx, "choose-candidate");
      const pending = ctx.session.pendingSelection;
      // Guard guarantees a pending selection; re-checked for type narrowing.
      if (pending === null) {
        return { kind: "error", reason: "no-pending-selection", message: "当前没有需要选择的候选列表" };
      }
      const candidate = pending.candidates.find((candidate) => candidate.id === candidateId);
      if (candidate === undefined) {
        return {
          kind: "error",
          reason: "candidate-not-found",
          message: `候选 ${candidateId} 不在待选列表中`,
        };
      }
      ctx.session.pendingSelection = null;
      if (pending.kind === "patron") {
        ctx.session.resolvedPatronId = candidate.id;
        ctx.session.resolvedPatronName = candidate.label;
        return {
          kind: "ok",
          event: { action: "choose-candidate", kind: "patron", candidate },
          next: { kind: "continue" },
        };
      }
      ctx.session.pendingCatalogRecordId = candidate.id;
      // 候选 label 带作者（用于列表区分）；title 单独回查，避免污染扫码提示。
      const record = getCatalogRecord(ctx.db, candidate.id);
      ctx.session.pendingCatalogRecordTitle = record?.title ?? candidate.label;
      return {
        kind: "ok",
        event: { action: "choose-candidate", kind: "catalog-record", candidate },
        next: { kind: "message", text: `请扫描《${ctx.session.pendingCatalogRecordTitle}》的册条码` },
      };
    },
  });

  registry.register("borrow", {
    guard: (s) => s.resolvedPatronId !== null && s.scannedBarcode !== null,
    run: (ctx) => {
      choiceOf(ctx, "borrow");
      const patronId = ctx.session.resolvedPatronId;
      const barcode = ctx.session.scannedBarcode;
      // Both non-null per the guard; re-checked for type narrowing.
      if (patronId === null) {
        return { kind: "error", reason: "patron-not-resolved", message: "请先解析借阅读者" };
      }
      if (barcode === null) {
        return { kind: "error", reason: "scan-required", message: "请先扫描要借的册条码" };
      }
      // AC4: 借出仍走领域命令与规则校验（不绕过）。
      const result = domainBorrow(ctx.db, {
        patronId,
        barcode,
        actor: ctx.actor,
        source: "ai",
        at: ctx.at,
      });
      if (result.ok) {
        ctx.session.scannedBarcode = null;
      }
      return { kind: "ok", event: { action: "borrow", result }, next: { kind: "done" } };
    },
  });

  registry.register("return-copy", {
    guard: (s) => s.scannedBarcode !== null,
    run: (ctx) => {
      choiceOf(ctx, "return-copy");
      const barcode = ctx.session.scannedBarcode;
      // Non-null per the guard; re-checked for type narrowing.
      if (barcode === null) {
        return { kind: "error", reason: "scan-required", message: "请先扫描要归还的册条码" };
      }
      const result = domainReturnCopy(ctx.db, {
        barcode,
        actor: ctx.actor,
        source: "ai",
        at: ctx.at,
      });
      if (result.ok) {
        ctx.session.scannedBarcode = null;
      }
      return { kind: "ok", event: { action: "return-copy", result }, next: { kind: "done" } };
    },
  });

  async function turn(message: string): Promise<TurnResult> {
    const events: TurnEvent[] = [];
    const turnAt = clock();
    for (let i = 0; i < MAX_LLM_TURNS; i += 1) {
      const context = buildLlmContext(session, message, registry.available(session));
      const reply = await llm.complete(context);
      if (reply.kind === "message") {
        return { kind: "message", text: reply.text, events };
      }
      const outcome: CommandOutcome = registry.dispatch(reply.choice, {
        session,
        db,
        actor,
        at: turnAt,
      });
      switch (outcome.kind) {
        case "refused":
          events.push({ action: "command-refused", command: outcome.command, message: outcome.message });
          return { kind: "error", reason: "command-refused", message: outcome.message, events };
        case "unavailable":
          events.push({
            action: "command-unavailable",
            command: outcome.command,
            reason: outcome.reason,
            message: outcome.message,
          });
          return { kind: "error", reason: "command-unavailable", message: outcome.message, events };
        case "error":
          return { kind: "error", reason: outcome.reason, message: outcome.message, events };
        case "ok": {
          events.push(outcome.event);
          if (outcome.next.kind === "continue") {
            continue;
          }
          if (outcome.next.kind === "done") {
            return { kind: "done", events };
          }
          if (outcome.next.kind === "candidates") {
            return { kind: "candidates", selection: outcome.next.selection, events };
          }
          return { kind: "message", text: outcome.next.text, events };
        }
      }
    }
    return {
      kind: "error",
      reason: "turn-limit",
      message: `一轮对话超过 ${MAX_LLM_TURNS} 次命令选择，已停止`,
      events,
    };
  }

  function scan(barcode: string): ScanResult {
    const copy = getCopyByBarcode(db, barcode);
    if (copy === null) {
      return { kind: "error", reason: "copy-not-found", message: `馆藏条码 ${barcode} 不存在` };
    }
    // 扫码定册：若会话正等着某本书目的册，扫码必须属于该书目（ADR 0014）。
    const pendingId = session.pendingCatalogRecordId;
    if (pendingId !== null && copy.catalogRecordId !== pendingId) {
      const title = session.pendingCatalogRecordTitle ?? "该书目";
      return {
        kind: "error",
        reason: "record-mismatch",
        message: `条码 ${barcode} 不属于《${title}》，请扫描《${title}》的册`,
      };
    }
    session.scannedBarcode = barcode;
    const record = getCatalogRecord(db, copy.catalogRecordId);
    // AC6: 每次编排操作产生 Audit Event，来源标记为 AI 代办。
    recordAuditEvent(db, {
      action: "scan-barcode",
      actor,
      source: "ai",
      summary: `扫码 ${barcode}（${record?.title ?? "未知书目"}）`,
      payload: { barcode, catalogRecordId: copy.catalogRecordId },
      result: { ok: true },
      at: clock(),
    });
    return {
      kind: "ok",
      barcode,
      catalogRecord: record === null ? null : { id: record.id, title: record.title },
    };
  }

  function snapshot(): SessionSnapshot {
    return {
      resolvedPatron:
        session.resolvedPatronId === null
          ? null
          : { id: session.resolvedPatronId, name: session.resolvedPatronName ?? "" },
      pendingCatalogRecord:
        session.pendingCatalogRecordId === null
          ? null
          : { id: session.pendingCatalogRecordId, title: session.pendingCatalogRecordTitle ?? "" },
      scannedBarcode: session.scannedBarcode,
    };
  }

  return { turn, scan, snapshot };
}
