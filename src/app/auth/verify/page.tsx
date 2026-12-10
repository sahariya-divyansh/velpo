import type { Metadata } from "next";
import { ConfirmSignIn } from "./ConfirmSignIn";

export const metadata: Metadata = { title: "Confirm sign in | Velpo", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  return (
    <main className="page page--narrow">
      <h1 className="detail__name">Sign in to Velpo</h1>
      <ConfirmSignIn token={token} />
    </main>
  );
}
