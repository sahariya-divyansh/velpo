import { db } from "@/db/client";
import { isAdminRequest } from "@/lib/admin-auth";
import { exportCompanies } from "@/repositories/companies";
import { api, ApiError } from "../../_lib/handler";

/** Admin: current companies in data/companies.json format, to commit admin edits back to the repo. */
export const GET = api({ name: "admin_export", rpm: 30 }, async (req) => {
  if (!(await isAdminRequest(req))) throw new ApiError(401, "unauthorized", "Sign in as admin");
  const body = JSON.stringify(await exportCompanies(db()), null, 2) + "\n";
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="companies.json"',
      "Cache-Control": "no-store",
    },
  });
});
