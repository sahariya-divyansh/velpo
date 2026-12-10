import type { AtsAdapter, AtsProvider } from "./adapter";
import { ashby } from "./ashby";
import { greenhouse } from "./greenhouse";
import { lever } from "./lever";

export const adapters: Record<AtsProvider, AtsAdapter> = { greenhouse, lever, ashby };
