"use client";

type EventName = "page_view" | "company_view" | "job_click" | "search";

function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

/** Cookieless, fire-and-forget event. Respects Do Not Track and Global Privacy Control. */
export function track(name: EventName, data: { slug?: string; path?: string } = {}): void {
  try {
    if (typeof window === "undefined" || optedOut()) return;
    const body = JSON.stringify({ name, ...data, referrer: name === "page_view" ? document.referrer || undefined : undefined });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/events", blob)) {
      void fetch("/api/events", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true });
    }
  } catch {
    /* analytics must never break the page */
  }
}
