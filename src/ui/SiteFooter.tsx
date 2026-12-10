import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="footer">
      <Link href="/submit">Submit a startup</Link>
      <Link href="/privacy">Privacy</Link>
      <span className="muted">Jobs refresh every 6 hours. Valuations link to their sources.</span>
    </footer>
  );
}
