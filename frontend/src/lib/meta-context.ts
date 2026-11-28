import { createContext, useContext } from "react";

import type { Meta } from "../types";

export interface MetaContextValue {
  meta: Meta | null;
  error: Error | null;
  loading: boolean;
  reload: () => void;
}

export const MetaContext = createContext<MetaContextValue | null>(null);

export function useMeta(): MetaContextValue {
  const context = useContext(MetaContext);
  if (!context) {
    throw new Error("useMeta must be used inside a MetaProvider.");
  }
  return context;
}
