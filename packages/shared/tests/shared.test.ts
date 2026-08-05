import { describe, expect, it } from "vitest";
// Tests exercise the package through its entry point — never lib/ directly.
import { SERVICE_NAME, type HealthStatus } from "../index";

describe("@library/shared", () => {
  it("exposes the canonical service name", () => {
    expect(SERVICE_NAME).toBe("ai-native-library");
  });

  it("defines the health status vocabulary", () => {
    const statuses: HealthStatus[] = ["ok", "degraded", "down"];
    expect(statuses).toContain("ok");
  });
});
