import type { MetadataRoute } from "next";
import { sqlClient } from "@/db/client";
import { logger } from "@/lib/logger";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const u = (p: string) => new URL(p, base).toString();
  const entries: MetadataRoute.Sitemap = [
    { url: u("/"), changeFrequency: "hourly", priority: 1 },
    { url: u("/submit"), changeFrequency: "yearly", priority: 0.3 },
    { url: u("/privacy"), changeFrequency: "yearly", priority: 0.1 },
  ];
  try {
    const rows = await sqlClient()<Array<{ slug: string; lastmod: string }>>`
      select c.slug, greatest(c.updated_at, coalesce(max(j.updated_at), c.updated_at))::text as lastmod
      from companies c left join jobs j on j.company_id = c.id
      group by c.id order by c.slug`;
    for (const r of rows) {
      entries.push({ url: u(`/companies/${r.slug}`), lastModified: new Date(r.lastmod), changeFrequency: "daily", priority: 0.8 });
    }
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "sitemap: companies unavailable");
  }
  return entries;
}
