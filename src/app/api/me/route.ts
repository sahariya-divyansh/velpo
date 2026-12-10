import { db } from "@/db/client";
import { userFromRequest } from "@/lib/session";
import { savedJobIds } from "@/services/account";
import { api } from "../_lib/handler";

/** Who is signed in, plus saved job ids for the save toggles. Never cached. */
export const GET = api({ name: "me", rpm: 120 }, async (req) => {
  const user = await userFromRequest(req);
  const body = user
    ? { user: { email: user.email, role: user.role }, savedJobIds: await savedJobIds(db(), user.id) }
    : { user: null, savedJobIds: [] };
  return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
});
