import { readFile } from "node:fs/promises";
import { db, sqlClient } from "@/db/client";
import { logger } from "@/lib/logger";
import { seedCompanies } from "@/services/seed";

async function main() {
  const raw: unknown = JSON.parse(await readFile("data/companies.json", "utf8"));
  const overwrite = process.argv.includes("--force");
  const n = await seedCompanies(db(), raw, { overwrite });
  logger.info({ companies: n, overwrite }, "seed complete");
  await sqlClient().end();
}

main().catch((err: unknown) => {
  logger.error({ err }, "seed failed");
  process.exit(1);
});
