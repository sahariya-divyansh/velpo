import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { safeNext } from "@/lib/tokens";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in | Velpo", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentUser()) redirect(next);
  return (
    <main className="page page--narrow">
      <p><Link href="/">Back to the map</Link></p>
      <h1 className="detail__name">Sign in</h1>
      <p className="detail__sub">Save jobs and get an email when matching roles are posted. We’ll email you a sign-in link; no password needed.</p>
      <LoginForm next={next} />
    </main>
  );
}
