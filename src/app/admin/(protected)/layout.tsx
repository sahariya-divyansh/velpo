import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/admin-auth";
import { signOut } from "@/app/account/actions";

export const metadata: Metadata = { title: "Admin | Velpo", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="admin">
      <header className="admin__bar">
        <Link href="/admin" className="admin__title">Velpo admin</Link>
        <nav className="admin__nav">
          <Link href="/">View site</Link>
          <a href="/api/admin/export">Export companies.json</a>
          <form action={signOut}>
            <button type="submit" className="linklike">Sign out</button>
          </form>
        </nav>
      </header>
      <main className="admin__main">{children}</main>
    </div>
  );
}
