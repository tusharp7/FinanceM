import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

type FilterValue = string | number | boolean | null | undefined;

/**
 * Keeps list filters in the URL so views are shareable and the back button
 * behaves. Mutating a filter resets pagination unless told otherwise.
 */
export function useFilters() {
  const [params, setParams] = useSearchParams();

  const update = useCallback(
    (
      patch: Record<string, FilterValue>,
      options: { resetOffset?: boolean } = {},
    ) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === undefined || value === "" || value === false) {
              next.delete(key);
            } else {
              next.set(key, String(value));
            }
          }
          if (options.resetOffset !== false) {
            next.delete("offset");
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const reset = useCallback(
    (keep: string[] = []) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams();
          for (const key of keep) {
            const value = previous.get(key);
            if (value !== null) next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return { params, update, reset };
}

export function paramInt(
  params: URLSearchParams,
  key: string,
  fallback: number,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const raw = params.get(key);
  if (raw === null || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function paramString(params: URLSearchParams, key: string, fallback = ""): string {
  return params.get(key) ?? fallback;
}
