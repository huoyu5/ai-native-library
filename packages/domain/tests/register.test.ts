import { describe, expect, it } from "vitest";
import { openDatabase, registerCatalogRecord, registerCopy, registerPatron } from "../index";

describe("registerPatron", () => {
  it("creates an active patron carrying its provenance", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    const patron = registerPatron(db, {
      name: "王小明",
      isActive: true,
      provenance: "dev-seed",
      actor: "system",
      source: "dev-seed",
      at,
    });

    expect(patron.id).toEqual(expect.any(String));
    expect(patron.name).toBe("王小明");
    expect(patron.isActive).toBe(true);
    expect(patron.provenance).toBe("dev-seed");
    expect(patron.createdAt).toBe(at.toISOString());
  });

  it("records an audit event for the mutation", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    const patron = registerPatron(db, {
      name: "李小红",
      isActive: false,
      provenance: "dev-seed",
      actor: "system",
      source: "dev-seed",
      at,
    });

    const event = db
      .prepare("SELECT * FROM audit_events WHERE action = 'register-patron'")
      .get() as { action: string; actor: string; source: string; summary: string; payload: string; result: string } | undefined;

    expect(event).toBeDefined();
    expect(event!.action).toBe("register-patron");
    expect(event!.actor).toBe("system");
    expect(event!.source).toBe("dev-seed");
    expect(event!.summary).toContain("李小红");
    expect(JSON.parse(event!.payload)).toEqual({ name: "李小红", isActive: false, provenance: "dev-seed" });
    expect(JSON.parse(event!.result)).toEqual({ patronId: patron.id });
  });
});

describe("registerCatalogRecord", () => {
  it("stores field-level provenance per key field (ADR 0005)", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    const record = registerCatalogRecord(db, {
      title: "草房子",
      author: "曹文轩",
      isbn: "978-7-5334-4031-6",
      provenance: "dev-seed",
      fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
      actor: "system",
      source: "dev-seed",
      at,
    });

    expect(record.title).toBe("草房子");
    expect(record.author).toBe("曹文轩");
    expect(record.isbn).toBe("978-7-5334-4031-6");
    expect(record.fieldProvenance).toEqual({ title: "dev-seed", author: "dev-seed", isbn: "dev-seed" });
    expect(record.createdAt).toBe(at.toISOString());

    const stored = db
      .prepare("SELECT field_provenance, provenance FROM catalog_records WHERE id = ?")
      .get(record.id) as { field_provenance: string; provenance: string };
    expect(JSON.parse(stored.field_provenance)).toEqual({ title: "dev-seed", author: "dev-seed", isbn: "dev-seed" });
    expect(stored.provenance).toBe("dev-seed");
  });

  it("records an audit event with the mutation's intent", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");

    const record = registerCatalogRecord(db, {
      title: "夏洛的网",
      author: "E.B.怀特",
      isbn: "978-7-5327-4292-5",
      provenance: "dev-seed",
      fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
      actor: "system",
      source: "dev-seed",
      at,
    });

    const event = db
      .prepare("SELECT * FROM audit_events WHERE action = 'register-catalog-record'")
      .get() as { summary: string; payload: string; result: string } | undefined;

    expect(event).toBeDefined();
    expect(event!.summary).toContain("夏洛的网");
    expect(JSON.parse(event!.payload)).toEqual({
      title: "夏洛的网",
      author: "E.B.怀特",
      isbn: "978-7-5327-4292-5",
      provenance: "dev-seed",
      fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
    });
    expect(JSON.parse(event!.result)).toEqual({ catalogRecordId: record.id });
  });
});

describe("registerCopy", () => {
  it("registers a copy under its catalog record with a disposition", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");
    const record = registerCatalogRecord(db, {
      title: "三体",
      author: "刘慈欣",
      isbn: "978-7-5366-9293-0",
      provenance: "dev-seed",
      fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
      actor: "system",
      source: "dev-seed",
      at,
    });

    const result = registerCopy(db, {
      barcode: "C0007",
      catalogRecordId: record.id,
      disposition: "on-shelf",
      provenance: "dev-seed",
      actor: "system",
      source: "dev-seed",
      at,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.barcode).toBe("C0007");
      expect(result.value.catalogRecordId).toBe(record.id);
      expect(result.value.disposition).toBe("on-shelf");
      expect(result.value.provenance).toBe("dev-seed");
      expect(result.value.createdAt).toBe(at.toISOString());
    }
  });

  it("rejects a barcode that is already registered (never reused)", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");
    const record = registerCatalogRecord(db, {
      title: "三体",
      author: "刘慈欣",
      isbn: "978-7-5366-9293-0",
      provenance: "dev-seed",
      fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
      actor: "system",
      source: "dev-seed",
      at,
    });
    const input = {
      barcode: "C0007",
      catalogRecordId: record.id,
      disposition: "on-shelf" as const,
      provenance: "dev-seed" as const,
      actor: "system",
      source: "dev-seed" as const,
      at,
    };
    registerCopy(db, input);

    const result = registerCopy(db, input);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("barcode-already-exists");
      expect(result.message).toContain("C0007");
    }
  });

  it("records an audit event for the mutation", () => {
    const db = openDatabase(":memory:");
    const at = new Date("2026-08-05T09:00:00+08:00");
    const record = registerCatalogRecord(db, {
      title: "三体",
      author: "刘慈欣",
      isbn: "978-7-5366-9293-0",
      provenance: "dev-seed",
      fieldProvenance: { title: "dev-seed", author: "dev-seed", isbn: "dev-seed" },
      actor: "system",
      source: "dev-seed",
      at,
    });

    const result = registerCopy(db, {
      barcode: "C0008",
      catalogRecordId: record.id,
      disposition: "damaged",
      provenance: "dev-seed",
      actor: "system",
      source: "dev-seed",
      at,
    });

    expect(result.ok).toBe(true);
    const copy = result.ok ? result.value : null;

    const event = db
      .prepare("SELECT * FROM audit_events WHERE action = 'register-copy'")
      .get() as { summary: string; payload: string; result: string } | undefined;

    expect(event).toBeDefined();
    expect(event!.summary).toContain("C0008");
    expect(JSON.parse(event!.payload)).toEqual({
      barcode: "C0008",
      catalogRecordId: record.id,
      disposition: "damaged",
      provenance: "dev-seed",
    });
    expect(JSON.parse(event!.result)).toEqual({ copyId: copy!.id });
  });
});
