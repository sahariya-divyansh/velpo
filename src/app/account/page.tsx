import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/db/client";
import { currentUser } from "@/lib/session";
import { describeAlert, listAlerts, listSavedJobs } from "@/services/account";
import { removeAlert, removeSavedJob, signOut } from "./actions";
import { DeleteAccount } from "./DeleteAccount";

export const metadata: Metadata = { title: "Your account | Velpo", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/account");
  const { error } = await searchParams;
  const [saved, alerts] = await Promise.all([listSavedJobs(db(), user.id), listAlerts(db(), user.id)]);

  return (
    <main className="page">
      <p><Link href="/">Back to the map</Link></p>
      <h1 className="detail__name">Your account</h1>
      <p className="detail__sub">
        Signed in as {user.email}.{" "}
        {user.role === "admin" && <><Link href="/admin">Open admin</Link>. </>}
      </p>
      {error === "not_admin" && <p className="notice">This account doesn’t have admin access.</p>}

      <h2 className="section-title">Saved jobs</h2>
      {saved.length === 0 ? (
        <p className="muted">No saved jobs yet. Use “Save” next to any role.</p>
      ) : (
        <ul className="jobs">
          {saved.map((j) => (
            <li key={j.id} className="job job--row">
              <a href={j.url} target="_blank" rel="noopener noreferrer">
                <div className="job__title">{j.title}</div>
                <div className="job__meta">
                  <span className="job__company">{j.company.name}. </span>
                  {j.status === "closed" ? "No longer open" : j.locationText}
                </div>
              </a>
              <form action={removeSavedJob}>
                <input type="hidden" name="jobId" value={j.id} />
                <button type="submit" className="linklike">Remove</button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <h2 className="section-title">Email alerts</h2>
      {alerts.length === 0 ? (
        <p className="muted">No alerts. Search for a role or open a company, then choose “Email me new roles”.</p>
      ) : (
        <ul className="jobs">
          {alerts.map((a) => (
            <li key={a.id} className="job job--row">
              <div>
                <div className="job__title">{describeAlert(a)}</div>
                <div className="job__meta">
                  Daily digest{a.lastSentAt ? `, last sent ${new Date(a.lastSentAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}
                </div>
              </div>
              <form action={removeAlert}>
                <input type="hidden" name="alertId" value={a.id} />
                <button type="submit" className="linklike">Delete</button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <h2 className="section-title">Session</h2>
      <form action={signOut}>
        <button type="submit" className="btn">Sign out</button>
      </form>

      <h2 className="section-title">Delete account</h2>
      <p className="muted">Removes your email, saved jobs and alerts. This can’t be undone.</p>
      <DeleteAccount />
    </main>
  );
}
