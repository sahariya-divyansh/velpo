import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { logger } from "@/lib/logger";
import { getCompanies, getCompanyDetail } from "@/services/catalog";
import { CompanyDetailView } from "@/ui/CompanyDetailView";
import { jobCount, valuationLine } from "@/ui/types";

/** ISR company pages: prebuilt when the DB is reachable at build, otherwise generated on first request. */
export const revalidate = 3600;
export const dynamicParams = true;

type Params = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  try {
    return (await getCompanies()).map((c) => ({ slug: c.slug }));
  } catch (err) {
    logger.warn({ err: err instanceof Error ? err.message : String(err) }, "company pages: no static params");
    return [];
  }
}

async function load(slug: string) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  return getCompanyDetail(slug);
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = await load((await params).slug);
  if (!c) return { title: "Company not found | Velpo" };
  return {
    title: `${c.name}: ${jobCount(c.openJobs, c.jobsTracked)} in San Francisco | Velpo`,
    description: `${c.name}, ${c.address}. ${valuationLine(c)}. ${jobCount(c.openJobs, c.jobsTracked)}.`,
  };
}

export default async function CompanyPage({ params }: Params) {
  const c = await load((await params).slug);
  if (!c) notFound();
  return (
    <main className="page">
      <p>
        <Link href={`/?company=${c.slug}`}>See {c.name} on the map</Link>
      </p>
      <div className="detail">
        <CompanyDetailView c={c} remote={false} headingLevel={1} />
      </div>
    </main>
  );
}
