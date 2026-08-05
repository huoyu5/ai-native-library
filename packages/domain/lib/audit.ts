import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { AuditEvent, CommandContext } from "./types";

/**
 * Appends an Audit Event for a completed mutation (ADR 0006). Call inside the
 * same transaction as the mutation so both commit or neither does. Stores only
 * structured facts — intent summary, command params, result — never AI
 * transcripts or prompt content.
 */
export function writeAuditEvent(
  db: Database.Database,
  context: CommandContext,
  action: string,
  summary: string,
  payload: unknown,
  result: unknown,
  at: Date,
): AuditEvent {
  const occurredAt = at.toISOString();
  const event: AuditEvent = {
    id: randomUUID(),
    occurredAt,
    action,
    actor: context.actor,
    source: context.source,
    summary,
    payload,
    result,
    createdAt: occurredAt,
  };
  db.prepare(
    `INSERT INTO audit_events (id, occurred_at, action, actor, source, summary, payload, result, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    event.id,
    event.occurredAt,
    event.action,
    event.actor,
    event.source,
    event.summary,
    JSON.stringify(event.payload),
    JSON.stringify(event.result),
    event.createdAt,
  );
  return event;
}

export interface RecordAuditEventInput extends CommandContext {
  /** Domain action name, e.g. "scan-barcode". */
  action: string;
  /** Human-readable one-line summary of what happened. */
  summary: string;
  /** Structured facts about the operation (params). */
  payload: unknown;
  /** Structured outcome of the operation. */
  result: unknown;
}

/**
 * Audit-only command for operations the domain didn't mutate itself. The
 * orchestration layer uses it to record physically meaningful steps that are
 * not domain mutations — e.g. a barcode scan (AC6: every orchestrated
 * operation leaves an Audit Event with source = "ai").
 */
export function recordAuditEvent(
  db: Database.Database,
  input: RecordAuditEventInput,
): AuditEvent {
  const at = input.at ?? new Date();
  return writeAuditEvent(
    db,
    input,
    input.action,
    input.summary,
    input.payload,
    input.result,
    at,
  );
}
