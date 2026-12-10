import { z } from "zod";
import { looksRemote, parseDate } from "@/domain/job";
import { defineAdapter } from "./adapter";

const Posting = z.object({
  id: z.string(),
  text: z.string(),
  hostedUrl: z.string().url(),
  createdAt: z.number().nullable().optional(),
  workplaceType: z.string().nullable().optional(),
  categories: z
    .object({
      department: z.string().nullable().optional(),
      team: z.string().nullable().optional(),
      location: z.string().nullable().optional(),
    })
    .partial()
    .optional(),
});

const Payload = z.array(Posting);

export const lever = defineAdapter({
  provider: "lever",
  boardUrl: (slug) => `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  parse(raw) {
    return Payload.parse(raw).map((p) => {
      const loc = p.categories?.location ?? null;
      return {
        externalId: p.id,
        title: p.text,
        department: p.categories?.department ?? p.categories?.team ?? null,
        locationText: loc,
        remote: p.workplaceType === "remote" || looksRemote(loc),
        url: p.hostedUrl,
        postedAt: parseDate(p.createdAt),
      };
    });
  },
});
