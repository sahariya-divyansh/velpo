import { z } from "zod";
import { db } from "@/db/client";
import { ANALYTICS_EVENTS } from "@/db/schema";
import { insertEvent } from "@/repositories/analytics";
import { api } from "../_lib/handler";

const Event = z.object({
  name: z.enum(ANALYTICS_EVENTS),
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
  path: z.string().max(120).optional(),
  referrer: z.string().max(500).optional(),
});

function refHost(referrer: string | undefined, selfHost: string): string | null {
  if (!referrer) return null;
  try {
    const h = new URL(referrer).host.replace(/^www\./, "");
    return h && h !== selfHost ? h.slice(0, 100) : null;
  } catch {
    return null;
  }
}

/**
 * Cookieless analytics beacon. Stores event name, slug/path and the referrer's
 * host only: no IP, no user agent, no identifiers. Always answers 204.
 */
export const POST = api({ name: "events", rpm: 120 }, async (req) => {
  if (req.headers.get("dnt") === "1" || req.headers.get("sec-gpc") === "1") return new Response(null, { status: 204 });
  const text = (await req.text()).slice(0, 2000);
  let parsed;
  try {
    parsed = Event.safeParse(JSON.parse(text));
  } catch {
    return new Response(null, { status: 204 });
  }
  if (parsed.success) {
    const e = parsed.data;
    const selfHost = new URL(req.url).host.replace(/^www\./, "");
    await insertEvent(db(), {
      name: e.name,
      slug: e.slug ?? null,
      path: e.path ? e.path.toLowerCase().trim() : null,
      referrerHost: refHost(e.referrer, selfHost),
    }).catch(() => {});
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
