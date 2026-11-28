import type {
  AnalyticsOverview,
  Batch,
  CategoryPage,
  CommitResponse,
  ImportHistory,
  ImportPreview,
  MerchantPage,
  MerchantUpdateResponse,
  Meta,
  ResetResponse,
  TransactionPage,
  TransactionUpdateResponse,
} from "./types";

const BASE = "/api";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "request_failed") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers:
      options.body instanceof FormData
        ? options.headers
        : { "Content-Type": "application/json", ...(options.headers ?? {}) },
  });

  if (!response.ok) {
    let message = response.statusText || "Request failed";
    let code = "request_failed";
    try {
      const payload = (await response.json()) as { detail?: string; code?: string };
      message = payload.detail || message;
      code = payload.code || code;
    } catch {
      // Keep the HTTP status text when the body is not JSON.
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}

function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  const suffix = search.toString();
  return suffix ? `?${suffix}` : "";
}

export const api = {
  meta: () => request<Meta>("/meta"),
  overview: (params: { date_from?: string; date_to?: string } = {}) =>
    request<AnalyticsOverview>(`/analytics/overview${query(params)}`),
  categories: () => request<CategoryPage>("/categories"),
  imports: () => request<ImportHistory>("/imports"),
  batch: (id: number, limit = 50, offset = 0) =>
    request<ImportPreview>(`/imports/${id}${query({ limit, offset })}`),
  commit: (id: number, force = false) =>
    request<CommitResponse>(`/imports/${id}/commit${query({ force })}`, { method: "POST" }),
  upload: (file: File, password: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("password", password);
    return request<ImportPreview>("/imports/inspect", { method: "POST", body: form });
  },
  sample: () => request<ImportPreview>("/imports/sample", { method: "POST" }),
  transactions: (params: {
    search?: string;
    category?: string;
    direction?: string;
    is_transfer?: boolean;
    date_from?: string;
    date_to?: string;
    limit?: number;
    offset?: number;
  }) => request<TransactionPage>(`/transactions${query(params)}`),
  updateTransaction: (
    id: number,
    payload: { category_key?: string; is_transfer?: boolean; apply_to_merchant?: boolean },
  ) =>
    request<TransactionUpdateResponse>(`/transactions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  merchants: (params: {
    search?: string;
    category?: string;
    is_transfer?: boolean;
    limit?: number;
    offset?: number;
  }) => request<MerchantPage>(`/merchants${query(params)}`),
  updateMerchant: (payload: {
    key: string;
    category_key?: string;
    is_transfer?: boolean;
    apply_to_transactions?: boolean;
  }) =>
    request<MerchantUpdateResponse>("/merchants", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  reset: (confirm: string) =>
    request<ResetResponse>("/admin/reset", {
      method: "POST",
      body: JSON.stringify({ confirm }),
    }),
  csvUrl: (
    params: Record<string, string | number | boolean | undefined | null> = {},
  ) => `${BASE}/reports/transactions.csv${query(params)}`,
};

export type { Batch };
