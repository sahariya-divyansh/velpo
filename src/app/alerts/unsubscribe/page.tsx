import type { Metadata } from "next";
import { Unsubscribe } from "./Unsubscribe";

export const metadata: Metadata = { title: "Stop alert | Velpo", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  return (
    <main className="page page--narrow">
      <h1 className="detail__name">Stop this alert</h1>
      <Unsubscribe token={token} />
    </main>
  );
}
