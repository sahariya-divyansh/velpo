import pino from "pino";

/** Structured JSON logger. Never log secrets or full connection strings. */
export function createLogger(service: string) {
  return pino({
    level: process.env.LOG_LEVEL ?? "info",
    base: { service },
    redact: ["DATABASE_URL", "REDIS_URL", "*.password", "*.token", "req.headers.authorization"],
  });
}

export type Logger = ReturnType<typeof createLogger>;

export const logger = createLogger(process.env.SERVICE_NAME ?? "velpo-web");
