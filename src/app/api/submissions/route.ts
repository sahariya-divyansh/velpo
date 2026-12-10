import { db } from "@/db/client";
import { SubmissionInput } from "@/domain/submission";
import { clientIp } from "@/lib/rate-limit";
import { submit, SubmissionError } from "@/services/submissions";
import { api, ApiError } from "../_lib/handler";

const MAX_BYTES = 8_000;

/** Public: "submit a startup" and "report an error". 5 per IP per hour; stored for admin review only. */
export const POST = api({ name: "submissions", rpm: 5, windowSec: 3600 }, async (req) => {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Send JSON");
  }
  const text = await req.text();
  if (text.length > MAX_BYTES) throw new ApiError(413, "too_large", "Submission is too long");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "Invalid JSON");
  }
  const input = SubmissionInput.parse(body);
  try {
    const r = await submit(db(), input, clientIp(req.headers));
    return Response.json({ ok: true, status: r.status === "discarded" ? "received" : r.status }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof SubmissionError) throw new ApiError(404, err.code, err.message);
    throw err;
  }
});
