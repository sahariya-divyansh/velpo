import { db } from "@/db/client";
import { unsubscribe } from "@/services/account";
import { api, ApiError } from "../../_lib/handler";

/**
 * RFC 8058 one-click unsubscribe (mail clients POST here from the
 * List-Unsubscribe header). The signed token is the authorization.
 */
export const POST = api({ name: "unsubscribe", rpm: 30, allowCrossSite: true }, async (req) => {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!(await unsubscribe(db(), token))) throw new ApiError(400, "invalid_token", "Invalid unsubscribe link");
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
