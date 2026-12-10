import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

declare global {
  var __velpoSql: ReturnType<typeof postgres> | undefined;
}

/** One connection pool per process (reused across dev hot reloads). */
export function sqlClient() {
  globalThis.__velpoSql ??= postgres(env().DATABASE_URL, {
    max: Number(process.env.DB_POOL_MAX ?? 10),
    idle_timeout: 20,
    connect_timeout: 5,
    connection: { statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 5000) },
  });
  return globalThis.__velpoSql;
}

export const db = () => drizzle(sqlClient(), { schema });
export type Db = ReturnType<typeof db>;
