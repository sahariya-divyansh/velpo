import { z } from "zod";
import { looksRemote, parseDate, type NormalizedJob } from "@/domain/job";
import { defineAdapter } from "./adapter";

const Job = z.object({
  id: z.number(),
  title: z.string(),
  absolute_url: z.string().url(),
  location: z.object({ name: z.string().nullable() }).nullable().optional(),
  first_published: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

const Department = z.object({
  id: z.number(),
  name: z.string(),
  child_ids: z.array(z.number()).optional(),
  jobs: z.array(Job),
});

const Payload = z.object({ departments: z.array(Department) });

/** Uses the /departments endpoint: it returns every job, grouped by department, without HTML bodies. */
export const greenhouse = defineAdapter({
  provider: "greenhouse",
  boardUrl: (slug) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/departments`,
  parse(raw) {
    const { departments } = Payload.parse(raw);
    // Leaf departments first so a job listed under parent and child gets the specific name.
    const ordered = [...departments].sort((a, b) => (a.child_ids?.length ?? 0) - (b.child_ids?.length ?? 0));
    const out: NormalizedJob[] = [];
    for (const d of ordered) {
      for (const j of d.jobs) {
        const loc = j.location?.name ?? null;
        out.push({
          externalId: String(j.id),
          title: j.title,
          department: d.id === 0 ? null : d.name,
          locationText: loc,
          remote: looksRemote(loc, j.title),
          url: j.absolute_url,
          postedAt: parseDate(j.first_published ?? j.updated_at),
        });
      }
    }
    return out;
  },
});
