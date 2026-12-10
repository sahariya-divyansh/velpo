import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCompanyDetail } from "@/services/catalog";
import { PageView } from "@/ui/PageView";
import { SubmissionForm } from "@/ui/SubmissionForm";

export const metadata: Metadata = { title: "Report an error | Velpo", robots: { index: false } };

type Props = { searchParams: Promise<{ company?: string }> };

export default async function ReportPage({ searchParams }: Props) {
  const slug = (await searchParams).company ?? "";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) notFound();
  const c = await getCompanyDetail(slug);
  if (!c) notFound();
  return (
    <main className="page">
      <p><Link href={`/companies/${c.slug}`}>Back to {c.name}</Link></p>
      <h1 className="detail__name">Report an error on {c.name}</h1>
      <p className="detail__sub">Tell us what’s wrong. An editor checks the sources before changing anything.</p>
      <SubmissionForm kind="correction" company={{ slug: c.slug, name: c.name }} />
      <PageView slug={c.slug} />
    </main>
  );
}
