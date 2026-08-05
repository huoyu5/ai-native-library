import Fastify from "fastify";
import { SERVICE_NAME, type HealthStatus } from "@library/shared";

export interface HealthPayload {
  status: HealthStatus;
  service: string;
}

/** Builds the Fastify app. Exported for tests (via inject) and the entry point. */
export function buildApp() {
  const app = Fastify({ logger: false });

  app.get("/health", async (): Promise<HealthPayload> => {
    return { status: "ok", service: SERVICE_NAME };
  });

  return app;
}
