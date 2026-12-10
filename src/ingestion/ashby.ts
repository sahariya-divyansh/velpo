import { z } from "zod";
import { looksRemote, parseDate } from "@/domain/job";
import { defineAdapter } from "./adapter";

const Job = z.object({
  id: z.string(),
  title: z.string(),
  department: z.string().nullable().optional(),
  team: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  isRemote: z.boolean().nullable().optional(),
  workplaceType: z.string().nullable().optional(),
  isListed: z.boolean().optional(),
  publishedAt: z.string().nullable().optional(),
  jobUrl: z.string().url(),
});

const Payload = z.object({ jobs: z.array(Job) });

export const ashby = defineAdapter({
  provider: "ashby",
  boardUrl: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
  parse(raw) {
    return Payload.parse(raw)
      .jobs.filter((j) => j.isListed !== false)
      .map((j) => ({
        externalId: j.id,
        title: j.title,
        department: j.department ?? j.team ?? null,
        locationText: j.location ?? null,
        remote: j.isRemote === true || j.workplaceType === "Remote" || looksRemote(j.location),
        url: j.jobUrl,
        postedAt: parseDate(j.publishedAt),
      }));
  },
});
