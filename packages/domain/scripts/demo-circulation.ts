/**
 * 馆员视角演示：借还闭环（ticket #2 验收）。
 *
 * 运行：pnpm --filter @library/domain demo
 * 默认使用内存库；设 DB_PATH 可用文件库（例如 .\data.db）。
 */
import { borrow, openDatabase, returnCopy, seedDevData } from "../index";

const dbPath = process.env.DB_PATH ?? ":memory:";
const db = openDatabase(dbPath);
const actor = "demo-script";
const source = "api";

const seed = seedDevData(db);
if (seed.seeded) {
  console.log(`已注入开发种子：${seed.patrons.length} 位借阅读者、${seed.copies.length} 册馆藏。\n`);
} else {
  console.log("数据库已有数据，跳过种子注入。\n");
}

const patron = db.prepare("SELECT id, name FROM patrons WHERE is_active = 1 LIMIT 1").get() as {
  id: string;
  name: string;
};

console.log("── 借出 ──");
const loan = borrow(db, {
  patronId: patron.id,
  barcode: "C0001",
  actor,
  source,
  at: new Date("2026-08-05T09:00:00+08:00"),
});
if (loan.ok) {
  console.log(`✓ 「${patron.name}」借出 C0001，到期日（快照）：${loan.value.dueAt}\n`);
} else {
  console.log(`✗ 借出失败：${loan.message}\n`);
}

console.log("── 借出拒绝演示 ──");
const damaged = borrow(db, {
  patronId: patron.id,
  barcode: "C0002",
  actor,
  source,
});
console.log(damaged.ok ? "✗ 不应成功" : `✗ 损坏册被拒：${damaged.message}`);
const inactive = db.prepare("SELECT id, name FROM patrons WHERE is_active = 0 LIMIT 1").get() as {
  id: string;
  name: string;
};
const rejected = borrow(db, { patronId: inactive.id, barcode: "C0003", actor, source });
console.log(rejected.ok ? "✗ 不应成功" : `✗ 停用读者被拒：${rejected.message}\n`);

console.log("── 归还 ──");
const returned = returnCopy(db, { barcode: "C0001", actor, source });
if (returned.ok) {
  console.log(
    returned.value.overdueDays === null
      ? "✓ C0001 已归还，未逾期。"
      : `✓ C0001 已归还，逾期 ${returned.value.overdueDays} 天。`,
  );
  console.log(`  再次借出 C0001：${borrow(db, { patronId: patron.id, barcode: "C0001", actor, source }).ok ? "成功，册已恢复可用。" : "失败。"}\n`);
} else {
  console.log(`✗ 归还失败：${returned.message}\n`);
}

console.log("── 逾期归还演示 ──");
const early = new Date("2026-08-05T09:00:00+08:00");
const borrower = db.prepare("SELECT id, name FROM patrons WHERE is_active = 1 ORDER BY rowid LIMIT 1 OFFSET 1").get() as {
  id: string;
  name: string;
};
const earlyLoan = borrow(db, { patronId: borrower.id, barcode: "C0006", actor, source, at: early });
if (!earlyLoan.ok) {
  console.log(`✗ 借出 C0006 失败：${earlyLoan.message}`);
} else {
  const late = returnCopy(db, {
    barcode: "C0006",
    actor,
    source,
    at: new Date(early.getTime() + 20 * 24 * 60 * 60 * 1000),
  });
  console.log(
    late.ok
      ? `（「${borrower.name}」${new Date(earlyLoan.value.borrowedAt).toLocaleDateString()} 借出 C0006，20 天后归还）${late.value.overdueDays === null ? "未逾期。" : `逾期 ${late.value.overdueDays} 天。`}`
      : `✗ 归还失败：${late.message}`,
  );
}

console.log("\n完成。");
