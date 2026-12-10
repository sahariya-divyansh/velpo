"use client";

import { useEffect } from "react";
import { track } from "./analytics";

/** Drop-in page-view beacon for server-rendered pages. */
export function PageView({ slug }: { slug?: string }) {
  useEffect(() => {
    track("page_view", { path: window.location.pathname, slug });
  }, [slug]);
  return null;
}
