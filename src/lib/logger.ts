import pino from "pino";

/** Structured JSON logger. Never log secrets or full connection strings. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.SERVICE_NAME ?? "velpo-web" },
  redact: ["DATABASE_URL", "REDIS_URL", "*.password", "*.token", "req.headers.authorization"],
});
