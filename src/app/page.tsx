import { logger } from "@/lib/logger";
import type { CompanySummary } from "@/repositories/read";
import { getCompanies } from "@/services/catalog";
import { Explorer } from "@/ui/Explorer";

/** ISR: regenerated at most every 5 min, and on demand after each job sync. */
export const revalidate = 300;

export default async function Home() {
  let initial: CompanySummary[] = [];
  try {
    initial = await getCompanies();
  } catch (err) {
    // Built without DB access (e.g. CI): the client fetches /api/companies instead.
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "home: companies unavailable at render");
  }
  return <Explorer initial={initial} />;
}
