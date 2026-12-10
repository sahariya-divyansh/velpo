import { inArray, sql } from "drizzle-orm";
import { alerts } from "@/db/schema";
import type { Db } from "@/db/client";
import { escapeHtml, sendEmail as defaultSend, type Email } from "@/lib/email";
import type { Logger } from "@/lib/logger";
import { siteUrl } from "@/lib/site";
import { describeAlert, unsubscribeToken } from "./account";

/** Digests go out at most once per ~day per alert, even though the worker runs every 6 hours. */
export const MIN_HOURS_BETWEEN_DIGESTS = 20;
const MAX_JOBS_PER_ALERT = 15;

type DueAlert = {
  id: string; user_id: string; email: string; query: string | null; remote_only: boolean; checked_at: string;
  company_id: string | null; company_name: string | null; company_slug: string | null;
};

type NewJob = { title: string; url: string; location_text: string | null; company_name: string };

export type DigestResult = { users: number; emailsSent: number; alertsWithJobs: number; failures: number };

/**
 * For each due alert, finds open jobs first seen since the alert was last
 * checked and emails one digest per user. On send failure the alerts aren't
 * advanced, so the next run retries them.
 */
export async function runAlertDigests(
  db: Db,
  opts: { send?: (m: Email) => Promise<void>; logger?: Logger; now?: Date } = {},
): Promise<DigestResult> {
  const send = opts.send ?? defaultSend;
  const runAt = (opts.now ?? new Date()).toISOString();
  const due = await db.execute<DueAlert>(sql`
    select a.id, a.user_id, u.email, a.query, a.remote_only, a.checked_at::text as checked_at,
           a.company_id, c.name as company_name, c.slug as company_slug
    from alerts a
    join users u on u.id = a.user_id
    left join companies c on c.id = a.company_id
    where a.active
      and (a.last_sent_at is null or a.last_sent_at < ${runAt}::timestamptz - make_interval(hours => ${MIN_HOURS_BETWEEN_DIGESTS}))
    order by a.user_id, a.created_at`);

  const byUser = new Map<string, DueAlert[]>();
  for (const a of due) byUser.set(a.user_id, [...(byUser.get(a.user_id) ?? []), a]);

  const result: DigestResult = { users: byUser.size, emailsSent: 0, alertsWithJobs: 0, failures: 0 };
  for (const [, list] of byUser) {
    const sections: Array<{ alert: DueAlert; jobs: NewJob[]; total: number }> = [];
    for (const a of list) {
      const conds = [sql`j.status = 'open'`, sql`j.first_seen_at > ${a.checked_at}::timestamptz`, sql`j.first_seen_at <= ${runAt}::timestamptz`];
      if (a.company_id) conds.push(sql`j.company_id = ${a.company_id}`);
      if (a.query) conds.push(sql`j.title ilike ${"%" + a.query.replace(/[\\%_]/g, (m) => "\\" + m) + "%"}`);
      if (a.remote_only) conds.push(sql`j.remote`);
      const where = conds.reduce((acc, c) => sql`${acc} and ${c}`);
      const rows = await db.execute<NewJob & { total: number }>(sql`
        select j.title, j.url, j.location_text, c.name as company_name, count(*) over ()::int as total
        from jobs j join companies c on c.id = j.company_id
        where ${where}
        order by j.first_seen_at desc
        limit ${MAX_JOBS_PER_ALERT}`);
      if (rows.length > 0) sections.push({ alert: a, jobs: [...rows], total: rows[0]!.total });
    }

    const ids = list.map((a) => a.id);
    if (sections.length === 0) {
      await db.update(alerts).set({ checkedAt: new Date(runAt) }).where(inArray(alerts.id, ids));
      continue;
    }
    try {
      await send(buildDigest(list[0]!.email, sections));
      await db.update(alerts).set({ checkedAt: new Date(runAt) }).where(inArray(alerts.id, ids));
      const sentIds = sections.map((s) => s.alert.id);
      await db.update(alerts).set({ lastSentAt: new Date(runAt) }).where(inArray(alerts.id, sentIds));
      result.emailsSent++;
      result.alertsWithJobs += sections.length;
    } catch (err) {
      result.failures++;
      opts.logger?.warn({ err: err instanceof Error ? err.message : String(err) }, "alert digest send failed; will retry");
    }
  }
  return result;
}

function alertLabel(a: DueAlert): string {
  return describeAlert({ company: a.company_name ? { name: a.company_name } : null, query: a.query, remoteOnly: a.remote_only });
}

export function buildDigest(to: string, sections: Array<{ alert: DueAlert; jobs: NewJob[]; total: number }>): Email {
  const base = siteUrl();
  const account = new URL("/account", base).toString();
  const total = sections.reduce((n, s) => n + s.total, 0);
  const firstUnsub = new URL(`/api/alerts/unsubscribe?token=${unsubscribeToken(sections[0]!.alert.id)}`, base).toString();

  const text = [
    `${total} new ${total === 1 ? "role" : "roles"} on Velpo`,
    "",
    ...sections.flatMap((s) => [
      `${alertLabel(s.alert)} (${s.total} new)`,
      ...s.jobs.map((j) => `- ${j.title}, ${j.company_name}${j.location_text ? `, ${j.location_text}` : ""}\n  ${j.url}`),
      s.total > s.jobs.length ? `  …and ${s.total - s.jobs.length} more on Velpo` : "",
      `  Stop this alert: ${new URL(`/alerts/unsubscribe?token=${unsubscribeToken(s.alert.id)}`, base)}`,
      "",
    ]),
    `Manage alerts: ${account}`,
  ].join("\n");

  const html = `<div style="font-family:system-ui,sans-serif;color:#14233a;max-width:560px">
<h1 style="font-size:20px">${total} new ${total === 1 ? "role" : "roles"} on Velpo</h1>
${sections
  .map(
    (s) => `<h2 style="font-size:16px;margin-top:24px">${escapeHtml(alertLabel(s.alert))} <span style="color:#5b6b7c;font-weight:400">(${s.total} new)</span></h2>
<ul style="padding-left:18px">${s.jobs
      .map((j) => `<li style="margin:6px 0"><a href="${escapeHtml(j.url)}" style="color:#1e6a73">${escapeHtml(j.title)}</a><br><span style="color:#5b6b7c">${escapeHtml(j.company_name)}${j.location_text ? `, ${escapeHtml(j.location_text)}` : ""}</span></li>`)
      .join("")}</ul>
${s.total > s.jobs.length ? `<p style="color:#5b6b7c">…and ${s.total - s.jobs.length} more on Velpo.</p>` : ""}
<p style="font-size:13px"><a href="${escapeHtml(new URL(`/alerts/unsubscribe?token=${unsubscribeToken(s.alert.id)}`, base).toString())}" style="color:#5b6b7c">Stop this alert</a></p>`,
  )
  .join("")}
<p style="font-size:13px;color:#5b6b7c;margin-top:28px">You get this because you set up alerts on Velpo. <a href="${escapeHtml(account)}" style="color:#5b6b7c">Manage alerts</a>.</p>
</div>`;

  return {
    to,
    subject: `${total} new ${total === 1 ? "role" : "roles"} matching your Velpo alerts`,
    text,
    html,
    headers: { "List-Unsubscribe": `<${firstUnsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}
