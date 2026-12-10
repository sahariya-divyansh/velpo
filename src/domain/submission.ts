import { z } from "zod";

const httpsUrl = z.string().trim().url().max(500).refine((u) => u.startsWith("https://"), "Use an https:// link");
const optionalEmail = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.string().email("Enter a valid email or leave it empty").optional());

/** Honeypot: hidden field that real users never fill in. */
const honeypot = z.string().max(0, "spam").optional();

export const NewCompanySubmission = z.object({
  kind: z.literal("new_company"),
  name: z.string().trim().min(2).max(120),
  website: httpsUrl,
  address: z.string().trim().max(200).optional(),
  sourceUrls: z.array(httpsUrl).min(1, "Add at least one source link").max(5),
  message: z.string().trim().max(2000).optional(),
  contactEmail: optionalEmail,
  website2: honeypot,
});

export const CORRECTION_FIELDS = ["address", "valuation", "website", "jobs", "name", "other"] as const;

export const CorrectionSubmission = z.object({
  kind: z.literal("correction"),
  companySlug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  field: z.enum(CORRECTION_FIELDS),
  message: z.string().trim().min(10, "Describe what’s wrong in a sentence or two").max(2000),
  sourceUrl: httpsUrl.optional().or(z.literal("").transform(() => undefined)),
  contactEmail: optionalEmail,
  website2: honeypot,
});

export const SubmissionInput = z.discriminatedUnion("kind", [NewCompanySubmission, CorrectionSubmission]);
export type SubmissionInput = z.infer<typeof SubmissionInput>;
