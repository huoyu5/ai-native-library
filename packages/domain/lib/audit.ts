import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { CommandContext } from "./types";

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
): void {
  const occurredAt = at.toISOString();
  db.prepare(
    `INSERT INTO audit_events (id, occurred_at, action, actor, source, summary, payload, result, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    occurredAt,
    action,
    context.actor,
    context.source,
    summary,
    JSON.stringify(payload),
    JSON.stringify(result),
    occurredAt,
  );
}
