/**
 * Domain types for the circulation core. Names and semantics follow
 * CONTEXT.md; the ADRs referenced here govern the field shapes.
 */

/**
 * Loan period snapshot, in calendar days: 到期日 = 借出日 + 14 自然日
 * (grilling decision Q6 — fixed default period, snapshotted at borrow time).
 */
export const LOAN_PERIOD_DAYS = 14;

/**
 * Field Provenance (ADR 0005): where a field's value came from.
 * 馆员确认值 | 可验证的外部书目值 | AI 建议值 | 开发种子.
 */
export type FieldSource = "librarian" | "external-source" | "ai-proposal" | "dev-seed";

/**
 * Copy Disposition（馆藏处置状态）— where the physical copy stands,
 * independent of loans. Only "on-shelf"（正常在馆）may be borrowed.
 */
export type CopyDisposition = "on-shelf" | "damaged" | "lost" | "withdrawn";

/**
 * Operation source of an audit event. AI 是操作来源而不是责任主体
 * (ADR 0006 / ADR 0002): the acting User Account stays the accountable party.
 */
export type OperationSource = "api" | "ai" | "dev-seed";

/** A person eligible to use the library's collection (Patron, 借阅读者). */
export interface Patron {
  id: string;
  name: string;
  isActive: boolean;
  provenance: FieldSource;
  createdAt: string;
}

/** Key fields of a Catalog Record that carry field-level provenance (ADR 0005). */
export type CatalogKeyField = "title" | "author" | "isbn";

/** A bibliographic description of one specific edition/carrier. */
export interface CatalogRecord {
  id: string;
  title: string;
  author: string;
  isbn: string;
  provenance: FieldSource;
  fieldProvenance: Record<CatalogKeyField, FieldSource>;
  createdAt: string;
}

/** A single physical item under a Catalog Record, identified by its Accession Barcode. */
export interface Copy {
  id: string;
  barcode: string;
  catalogRecordId: string;
  disposition: CopyDisposition;
  provenance: FieldSource;
  createdAt: string;
}

/** A loan of one Copy to one Patron, with the terms snapshotted at borrow time. */
export interface Loan {
  id: string;
  copyId: string;
  patronId: string;
  borrowedAt: string;
  dueAt: string;
  returnedAt: string | null;
  createdAt: string;
}

/** An immutable record of one business mutation (ADR 0006). */
export interface AuditEvent {
  id: string;
  occurredAt: string;
  action: string;
  actor: string;
  source: OperationSource;
  summary: string;
  payload: unknown;
  result: unknown;
  createdAt: string;
}

/**
 * Execution context every mutating command carries for the audit trail.
 *
 * ADR 0006 also asks for the Role held at the time of the mutation ("当时的
 * Role"). That is deliberately deferred: no User Account / Role model exists
 * yet (the ticket #2 entity set is Patron, Catalog Record, Copy, Loan, Audit
 * Event), so a role field would be empty speculation. It lands together with
 * the accounts/roles work; `actor` stays the accountability anchor.
 */
export interface CommandContext {
  /** The actual User Account performing the action (ADR 0006). */
  actor: string;
  /** Where the operation came from; "ai" marks an AI-orchestrated action. */
  source: OperationSource;
  /** Clock for deterministic tests; defaults to now. */
  at?: Date;
}

/** Discriminated command result: a value or a domain rejection. */
export type Result<T, R extends string> =
  | { ok: true; value: T }
  | { ok: false; reason: R; message: string };
