import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Pencil, Store, Upload } from "lucide-react";

import { api } from "../api";
import { MerchantEditor } from "../components/MerchantEditor";
import {
  CategoryPill,
  CategorySelect,
  EmptyState,
  ErrorBanner,
  Field,
  Money,
  PageHeader,
  Pagination,
  SearchInput,
  SkeletonRows,
} from "../components/ui";
import { formatDate, formatINR, formatNumber } from "../format";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { paramInt, useFilters } from "../lib/useFilters";
import { useMeta } from "../lib/meta-context";
import { useApi } from "../lib/useApi";
import type { Merchant } from "../types";
import styles from "./MerchantsPage.module.css";

export function MerchantsPage() {
  const { meta } = useMeta();
  const { params, update } = useFilters();

  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const transfer = params.get("transfer") ?? "all";
  const limit = paramInt(params, "limit", 50, 10, 100);
  const offset = paramInt(params, "offset", 0);

  const [search, setSearch] = useState(q);
  const debouncedSearch = useDebouncedValue(search, 350);
  const firstSearchRun = useRef(true);

  useEffect(() => {
    if (firstSearchRun.current) {
      firstSearchRun.current = false;
      return;
    }
    const next = debouncedSearch.trim();
    if (next === q) return;
    update({ q: next || null });
  }, [debouncedSearch, q, update]);

  useEffect(() => {
    setSearch(q);
  }, [q]);

  const [editing, setEditing] = useState<Merchant | null>(null);

  useEffect(() => {
    setEditing(null);
  }, [q, category, transfer, limit, offset]);

  const isTransfer =
    transfer === "only" ? true : transfer === "no" ? false : undefined;

  const state = useApi(
    `merchants:${q}|${category}|${transfer}|${limit}|${offset}`,
    () =>
      api.merchants({
        search: q || undefined,
        category: category || undefined,
        is_transfer: isTransfer,
        limit,
        offset,
      }),
  );

  const hasFilters = Boolean(q || category || transfer !== "all");
  const items = state.data?.items ?? [];
  const total = state.data?.total ?? 0;

  const clearFilters = () => {
    setSearch("");
    update({
      q: null,
      category: null,
      transfer: null,
      limit: null,
      offset: null,
    });
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Directory"
        title="Merchants"
        description="Mappings learned from your statements. Fix a category once and future imports follow it."
      />

      <section className="card">
        <div className={styles.searchRow}>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search merchants…"
          />
          <span className={styles.searchHint}>
            {state.loading && !state.data
              ? "Loading…"
              : `${formatNumber(total)} merchant${total === 1 ? "" : "s"}`}
          </span>
        </div>

        <div className={styles.filterGrid}>
          <Field label="Category" htmlFor="merchant-filter-category">
            <CategorySelect
              id="merchant-filter-category"
              value={category}
              onChange={(value) => update({ category: value || null })}
              includeAll
            />
          </Field>

          <Field label="Transfers" htmlFor="merchant-filter-transfer">
            <select
              id="merchant-filter-transfer"
              className="select"
              value={transfer}
              onChange={(event) =>
                update({
                  transfer: event.target.value === "all" ? null : event.target.value,
                })
              }
            >
              <option value="all">Include transfers</option>
              <option value="no">Exclude transfers</option>
              <option value="only">Only transfers</option>
            </select>
          </Field>

          <div className={styles.filterFoot}>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={clearFilters}
              disabled={!hasFilters}
            >
              Clear filters
            </button>
            <label className={styles.pageSize} htmlFor="merchant-filter-limit">
              Rows
              <select
                id="merchant-filter-limit"
                className={`select ${styles.rowsSelect}`}
                value={limit}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  update({ limit: next === 50 ? null : next });
                }}
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      <section className="card">
        <header className="card__header">
          <div>
            <h2 className="card__title">Merchant directory</h2>
            <p className="card__hint">
              {state.data ? `${formatNumber(total)} merchants` : "Loading…"}
            </p>
          </div>
          {state.loading && state.data ? (
            <span className="badge badge--neutral">Updating…</span>
          ) : null}
        </header>

        {state.error ? (
          <ErrorBanner error={state.error} onRetry={state.reload} />
        ) : null}

        {state.loading && !state.data ? <SkeletonRows rows={7} /> : null}

        {!state.loading && items.length === 0 ? (
          <EmptyState
            icon={<Store size={22} />}
            title={hasFilters ? "No merchants match" : "No merchants yet"}
            description={
              hasFilters
                ? "Try clearing a filter or searching for a different name."
                : (meta?.stats.transactions ?? 0) > 0
                  ? "Merchants appear after a statement is imported."
                  : "Import a statement to build your merchant directory."
            }
            action={
              hasFilters ? (
                <button type="button" className="btn btn--ghost" onClick={clearFilters}>
                  Clear filters
                </button>
              ) : (
                <Link className="btn btn--primary" to="/import">
                  <Upload size={15} aria-hidden="true" />
                  Import a statement
                </Link>
              )
            }
          />
        ) : null}

        {items.length > 0 ? (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Merchant</th>
                    <th>Category</th>
                    <th className="table__amount">Activity</th>
                    <th className="table__amount">Spent</th>
                    <th className="table__amount">Received</th>
                    <th>Last seen</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((merchant) => (
                    <tr key={merchant.key}>
                      <td>
                        <span className="table__primary">{merchant.display_name}</span>
                        <span className={styles.merchantKey}>{merchant.key}</span>
                      </td>
                      <td>
                        <CategoryPill categoryKey={merchant.category_key} />
                      </td>
                      <td className="table__amount">
                        {formatNumber(merchant.count)}
                      </td>
                      <td className="table__amount">
                        <span className="money">{formatINR(merchant.spend_paise)}</span>
                      </td>
                      <td className="table__amount">
                        <Money paise={merchant.received_paise} />
                      </td>
                      <td className="num">{formatDate(merchant.last_date)}</td>
                      <td className="table__actions">
                        <span className={styles.rowActions}>
                          <Link
                            className="btn btn--ghost btn--sm"
                            to={`/transactions?q=${encodeURIComponent(merchant.display_name)}`}
                          >
                            View
                            <ArrowRight size={13} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setEditing(merchant)}
                            aria-label={`Edit ${merchant.display_name}`}
                          >
                            <Pencil size={13} aria-hidden="true" />
                            Edit
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              total={total}
              limit={limit}
              offset={offset}
              onChange={(nextOffset) =>
                update(
                  { offset: nextOffset > 0 ? nextOffset : null },
                  { resetOffset: false },
                )
              }
              label="merchants"
            />
          </>
        ) : null}
      </section>

      {editing ? (
        <MerchantEditor
          merchant={editing}
          onClose={() => setEditing(null)}
          onSaved={() => state.reload()}
        />
      ) : null}
    </div>
  );
}
