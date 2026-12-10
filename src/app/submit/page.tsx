import type { Metadata } from "next";
import Link from "next/link";
import { PageView } from "@/ui/PageView";
import { SubmissionForm } from "@/ui/SubmissionForm";

export const metadata: Metadata = {
  title: "Submit a startup | Velpo",
  description: "Suggest a San Francisco startup for Velpo. Every submission is checked against its sources before it appears.",
  alternates: { canonical: "/submit" },
};

export default function SubmitPage() {
  return (
    <main className="page">
      <p><Link href="/">Back to the map</Link></p>
      <h1 className="detail__name">Submit a startup</h1>
      <p className="detail__sub">
        Velpo lists startups with an office in San Francisco. An editor verifies the company, its address and any valuation
        against public sources before adding it.
      </p>
      <SubmissionForm kind="new_company" />
      <PageView />
    </main>
  );
}
