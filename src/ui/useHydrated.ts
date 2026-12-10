"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** False during SSR and the hydration pass, true once React owns the DOM (event handlers attached). */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
