/**
 * AI 编排层演示（ticket #3 验收）：借还流程的唯一入口。
 *
 * 通过脚本化 stub LLM 驱动编排层：解析 Patron（单/多候选强制选择）、
 * 自然语言只定位书目并引导扫码定册、借出/归还仍走领域命令与规则校验、
 * 每次编排操作留下 source = "ai" 的审计事件（AC1–AC6）。
 *
 * 运行：pnpm --filter @library/orchestration demo
 * 默认使用内存库；设 DB_PATH 可用文件库（例如 .\data.db）。
 */
import { openDatabase, registerPatron, seedDevData } from "@library/domain";
import { createStubLlm, type StubLlmStep } from "@library/stub-llm";
import { createOrchestrator, type TurnEvent, type TurnResult } from "../index";

const dbPath = process.env.DB_PATH ?? ":memory:";
const db = openDatabase(dbPath);
const AT = new Date("2026-08-05T09:00:00+08:00");

const seed = seedDevData(db);
if (seed.seeded) {
  console.log(`已注入开发种子：${seed.patrons.length} 位借阅读者、${seed.catalogRecords.length} 种书目、${seed.copies.length} 册馆藏。\n`);
} else {
  console.log("数据库已有数据，跳过种子注入。\n");
}

// 故事 2 需要「同姓多候选」：注册一位王大明。
const extra = registerPatron(db, {
  name: "王大明",
  isActive: true,
  provenance: "dev-seed",
  actor: "demo-script",
  source: "ai",
  at: AT,
});
if (extra.isActive) {
  console.log("已补充注册借阅读者「王大明」（用于多候选演示）。\n");
}

function eventLine(event: TurnEvent): string {
  switch (event.action) {
    case "resolve-patron":
      return event.outcome === "single-hit"
        ? `解析读者 → ${event.patron?.name}（唯一命中）`
        : event.outcome === "multi-candidate"
          ? `解析读者 → ${event.candidates?.length ?? 0} 位候选，强制选择`
          : `解析读者 → 未找到`;
    case "resolve-catalog":
      return event.outcome === "single-hit"
        ? `解析书目 → 《${event.record?.title}》（唯一命中）`
        : event.outcome === "multi-candidate"
          ? `解析书目 → ${event.candidates?.length ?? 0} 种候选，强制选择`
          : `解析书目 → 未找到`;
    case "choose-candidate":
      return `选定${event.kind === "patron" ? "读者" : "书目"} → ${event.candidate.label}`;
    case "borrow":
      return event.result.ok
        ? `借出成功 → 到期日（快照）${event.result.value.dueAt}`
        : `借出被拒 → ${event.result.message}`;
    case "return-copy":
      return event.result.ok
        ? `归还成功 → ${event.result.value.overdueDays === null ? "未逾期" : `逾期 ${event.result.value.overdueDays} 天`}`
        : `归还被拒 → ${event.result.message}`;
    case "command-refused":
      return `命令不在白名单 → ${event.message}`;
    case "command-unavailable":
      return `命令暂不可用 → ${event.message}`;
  }
}

function print(result: TurnResult): void {
  for (const event of result.events) {
    console.log(`  · ${eventLine(event)}`);
  }
  if (result.kind === "message") {
    console.log(`  → AI 引导：${result.text}\n`);
  } else if (result.kind === "candidates") {
    console.log(`  → 请选择：${result.selection.candidates.map((c) => c.label).join(" / ")}\n`);
  } else if (result.kind === "done") {
    console.log(`  → 流程完成。\n`);
  } else {
    console.log(`  → 被规则拦截：${result.message}\n`);
  }
}

// ── 故事 1：单候选 Patron + 书目解析 + 扫码定册 + 借出 ──────────────────
console.log("── 故事 1：给王小明借《三体》 ──");
const stub1 = createStubLlm({
  script: [
    () => ({ kind: "command", choice: { command: "resolve-patron", query: "王小明" } }),
    () => ({ kind: "command", choice: { command: "resolve-catalog", query: "三体" } }),
    () => ({ kind: "command", choice: { command: "borrow" } }),
  ],
  onTurn: (ctx, i) => console.log(`  [stub turn ${i}] 可用命令：${ctx.availableCommands.join(", ")}`),
});
const orch1 = createOrchestrator({ db, llm: stub1, actor: "demo-script", at: () => AT });

const story1a = await orch1.turn("给王小明借《三体》");
print(story1a);

const scan1 = orch1.scan("C0006");
console.log(scan1.kind === "ok" ? `  ✓ 扫码 C0006（《三体》）` : `  ✗ ${scan1.message}`);
const story1b = await orch1.turn("（扫码完成）");
print(story1b);
console.log(`  会话快照：${JSON.stringify(orch1.snapshot())}\n`);

// ── 故事 2：多候选 Patron 强制选择 ───────────────────────────────────────
console.log("── 故事 2：给「王」姓读者借《夏洛的网》（多候选强制选择） ──");
const stub2 = createStubLlm({
  script: [
    () => ({ kind: "command", choice: { command: "resolve-patron", query: "王" } }),
    (ctx) => {
      const pending = ctx.pendingSelection;
      if (pending === null) {
        return { kind: "message", text: "没有待选列表" };
      }
      const target = pending.candidates.find((c) => c.label === "王大明");
      if (target === undefined) {
        return { kind: "message", text: "候选里没有王大明" };
      }
      return { kind: "command", choice: { command: "choose-candidate", candidateId: target.id } };
    },
    () => ({ kind: "command", choice: { command: "resolve-catalog", query: "夏洛的网" } }),
    () => ({ kind: "command", choice: { command: "borrow" } }),
  ],
});
const orch2 = createOrchestrator({ db, llm: stub2, actor: "demo-script", at: () => AT });

const story2a = await orch2.turn("给王大明借《夏洛的网》");
print(story2a);

const story2b = await orch2.turn("选王大明");
print(story2b);

const scan2 = orch2.scan("C0004");
console.log(scan2.kind === "ok" ? `  ✓ 扫码 C0004（《夏洛的网》）` : `  ✗ ${scan2.message}`);
const story2c = await orch2.turn("（扫码完成）");
print(story2c);
console.log(`  会话快照：${JSON.stringify(orch2.snapshot())}\n`);

// ── 故事 3：规则校验不被绕过 ─────────────────────────────────────────────
console.log("── 故事 3：规则校验不被绕过 ──");

const makeOrch = (script: StubLlmStep[]) =>
  createOrchestrator({ db, llm: createStubLlm({ script }), actor: "demo-script", at: () => AT });

const damaged = makeOrch([
  () => ({ kind: "command", choice: { command: "resolve-patron", query: "王小明" } }),
  () => ({ kind: "command", choice: { command: "resolve-catalog", query: "草房子" } }),
  () => ({ kind: "command", choice: { command: "borrow" } }),
]);
await damaged.turn("借《草房子》");
damaged.scan("C0002"); // 损坏册
console.log("  3a. 损坏册 C0002：");
print(await damaged.turn("（扫码完成）"));

const inactive = makeOrch([
  () => ({ kind: "command", choice: { command: "resolve-patron", query: "赵停用" } }),
]);
console.log("  3b. 停用读者赵停用：");
print(await inactive.turn("给赵停用借书"));

const onLoan = makeOrch([
  () => ({ kind: "command", choice: { command: "resolve-patron", query: "王小明" } }),
  () => ({ kind: "command", choice: { command: "resolve-catalog", query: "三体" } }),
  () => ({ kind: "command", choice: { command: "borrow" } }),
]);
await onLoan.turn("借《三体》");
onLoan.scan("C0006"); // 故事 1 已借给王小明
console.log("  3c. 已在借的 C0006（故事 1 已借给王小明）再次借出：");
print(await onLoan.turn("再借一次"));
console.log("");

// ── 故事 4：归还闭环 ─────────────────────────────────────────────────────
console.log("── 故事 4：归还闭环 ──");
const ret = makeOrch([
  () => ({ kind: "command", choice: { command: "resolve-patron", query: "李小红" } }),
  () => ({ kind: "command", choice: { command: "resolve-catalog", query: "昆虫记" } }),
  () => ({ kind: "command", choice: { command: "borrow" } }),
  () => ({ kind: "command", choice: { command: "return-copy" } }),
]);
await ret.turn("借《昆虫记》");
ret.scan("C0009");
await ret.turn("（扫码完成）");
ret.scan("C0009");
print(await ret.turn("还书"));
console.log(`  会话快照：${JSON.stringify(ret.snapshot())}\n`);

// ── 审计留痕（AC6） ──────────────────────────────────────────────────────
console.log("── 审计留痕（source = ai） ──");
const audit = db
  .prepare(
    "SELECT action, actor, summary FROM audit_events WHERE source = 'ai' ORDER BY rowid",
  )
  .all() as { action: string; actor: string; summary: string }[];
for (const row of audit) {
  console.log(`  · [${row.action}] ${row.summary}`);
}
console.log(`\n共 ${audit.length} 条 AI 代办审计事件。完成。`);
