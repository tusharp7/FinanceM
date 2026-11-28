import { useMemo, type ReactNode } from "react";

import { api } from "../api";
import { MetaContext } from "./meta-context";
import { useApi } from "./useApi";

export function MetaProvider({ children }: { children: ReactNode }) {
  const { data, error, loading, reload } = useApi("meta", api.meta);

  const value = useMemo(
    () => ({ meta: data, error, loading, reload }),
    [data, error, loading, reload],
  );

  return <MetaContext.Provider value={value}>{children}</MetaContext.Provider>;
}
