import { migrate } from "drizzle-orm/postgres-js/migrator";
import { db, sqlClient } from "@/db/client";
import { logger } from "@/lib/logger";

async function main() {
  await migrate(db(), { migrationsFolder: "./drizzle" });
  logger.info("migrations applied");
  await sqlClient().end();
}

main().catch((err: unknown) => {
  logger.error({ err }, "migration failed");
  process.exit(1);
});
