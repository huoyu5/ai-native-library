// Entry point for @library/domain — the public surface of the circulation
// core: the five entities' schema, registration commands, borrow/return
// commands and the dev seed command. Implementation lives in lib/ and is
// not importable from outside.
export { openDatabase } from "./lib/db";
export { borrow } from "./lib/borrow";
export { returnCopy } from "./lib/return";
export { registerCatalogRecord, registerCopy, registerPatron } from "./lib/register";
export { seedDevData } from "./lib/seeds";
export { recordAuditEvent } from "./lib/audit";
export {
  findCatalogRecords,
  findPatrons,
  getCatalogRecord,
  getCopyByBarcode,
  getPatron,
} from "./lib/resolve";
export type {
  FindCatalogRecordsQuery,
  FindPatronsQuery,
} from "./lib/resolve";

// The domain vocabulary: entity shapes, command inputs and the command
// result union, so consumers can name what the entry point hands them.
export { LOAN_PERIOD_DAYS } from "./lib/types";
export type {
  AuditEvent,
  CatalogKeyField,
  CatalogRecord,
  CommandContext,
  Copy,
  CopyDisposition,
  FieldSource,
  Loan,
  OperationSource,
  Patron,
  Result,
} from "./lib/types";
export type { BorrowInput, BorrowRejection } from "./lib/borrow";
export type { ReturnCopyInput, ReturnOutcome, ReturnRejection } from "./lib/return";
export type {
  RegisterCatalogRecordInput,
  RegisterCopyInput,
  RegisterPatronInput,
} from "./lib/register";
export type { SeedDevDataInput, SeedResult } from "./lib/seeds";
