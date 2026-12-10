import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { siteUrl } from "@/lib/site";
import { SessionProvider } from "@/ui/session";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

const description = "Map of San Francisco startups with sourced valuations and their open jobs, updated every 6 hours.";

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: "Velpo: San Francisco startups hiring now",
  description,
  applicationName: "Velpo",
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: "Velpo", title: "Velpo: San Francisco startups hiring now", description, url: "/" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f9fa" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
