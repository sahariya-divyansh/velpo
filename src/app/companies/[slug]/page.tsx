import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { logger } from "@/lib/logger";
import { getCompanies, getCompanyDetail } from "@/services/catalog";
import { CompanyDetailView } from "@/ui/CompanyDetailView";
import { PageView } from "@/ui/PageView";
import { SiteFooter } from "@/ui/SiteFooter";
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
  const title = `${c.name}: ${jobCount(c.openJobs, c.jobsTracked)} in San Francisco | Velpo`;
  const description = `${c.name}, ${c.address}. ${valuationLine(c)}. ${jobCount(c.openJobs, c.jobsTracked)}.`;
  return {
    title,
    description,
    alternates: { canonical: `/companies/${c.slug}` },
    openGraph: { type: "website", title, description, url: `/companies/${c.slug}` },
  };
}

/** schema.org Organization. Only facts we hold with a source; no JobPosting (we don't host the postings). */
function jsonLd(c: NonNullable<Awaited<ReturnType<typeof load>>>) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: c.name,
    url: c.website,
    ...(c.foundedYear ? { foundingDate: String(c.foundedYear) } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: c.address.split(",").slice(0, -2).join(",").trim() || c.address,
      addressLocality: "San Francisco",
      addressRegion: "CA",
      addressCountry: "US",
    },
    location: { "@type": "Place", geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lng } },
  };
}

export default async function CompanyPage({ params }: Params) {
  const c = await load((await params).slug);
  if (!c) notFound();
  return (
    <main className="page">
      <script
        type="application/ld+json"
        // JSON.stringify output with "<" escaped cannot break out of the script element.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(c)).replace(/</g, "\\u003c") }}
      />
      <p>
        <Link href={`/?company=${c.slug}`}>See {c.name} on the map</Link>
      </p>
      <div className="detail">
        <CompanyDetailView c={c} remote={false} headingLevel={1} />
      </div>
      <SiteFooter />
      <PageView slug={c.slug} />
    </main>
  );
}
