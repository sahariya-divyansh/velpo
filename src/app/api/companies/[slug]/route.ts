import { z } from "zod";
import { getCompanyDetail } from "@/services/catalog";
import { api, ApiError, cachedJson } from "../../_lib/handler";

const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80);

export const GET = api<{ params: Promise<{ slug: string }> }>({ name: "company" }, async (req, ctx) => {
  const parsed = Slug.safeParse((await ctx.params).slug);
  if (!parsed.success) throw new ApiError(400, "invalid_slug", "Invalid company slug");
  const company = await getCompanyDetail(parsed.data);
  if (!company) throw new ApiError(404, "not_found", "Company not found");
  return cachedJson(req, company, 300);
});
