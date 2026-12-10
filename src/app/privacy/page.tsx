import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy | Velpo", alternates: { canonical: "/privacy" } };

export default function PrivacyPage() {
  return (
    <main className="page prose">
      <p><Link href="/">Back to the map</Link></p>
      <h1 className="detail__name">Privacy</h1>
      <p>Velpo doesn’t use cookies for visitors, and doesn’t run third-party trackers or ads.</p>
      <h2 className="section-title">Usage counts</h2>
      <p>
        To see which pages and searches are useful, Velpo records anonymous events: the event type (such as a page view or a
        job click), the company or search term involved, and the website you came from (its domain only). It doesn’t store your
        IP address, browser details or any identifier, so events can’t be linked to you or to each other. If your browser sends
        Do Not Track or Global Privacy Control, nothing is recorded. Events are deleted after 400 days.
      </p>
      <h2 className="section-title">Submissions and reports</h2>
      <p>
        When you submit a startup or report an error, Velpo stores what you wrote, your email if you gave one, and a one-way
        keyed hash of your IP address used only to stop spam. Your email is used only to ask about that submission.
      </p>
      <h2 className="section-title">Job listings</h2>
      <p>Job links go to each company’s own careers page, which has its own privacy policy.</p>
    </main>
  );
}
