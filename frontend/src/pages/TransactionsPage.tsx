import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Pencil, Receipt, Upload } from "lucide-react";

import { api } from "../api";
import { TransactionEditor } from "../components/TransactionEditor";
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
import { useApi } from "../lib/useApi";
import type { Transaction } from "../types";
import styles from "./TransactionsPage.module.css";

export function TransactionsPage() {
  const { params, update } = useFilters();

  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const direction = params.get("direction") ?? "";
  const transfer = params.get("transfer") ?? "all";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const limit = paramInt(params, "limit", 25, 10, 100);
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

  const [editing, setEditing] = useState<Transaction | null>(null);

  useEffect(() => {
    setEditing(null);
  }, [q, category, direction, transfer, from, to, limit, offset]);

  const isTransfer =
    transfer === "only" ? true : transfer === "no" ? false : undefined;

  const state = useApi(
    `transactions:${q}|${category}|${direction}|${transfer}|${from}|${to}|${limit}|${offset}`,
    () =>
      api.transactions({
        search: q || undefined,
        category: category || undefined,
        direction: direction || undefined,
        is_transfer: isTransfer,
        date_from: from || undefined,
        date_to: to || undefined,
        limit,
        offset,
      }),
  );

  const hasFilters = Boolean(
    q || category || direction || transfer !== "all" || from || to,
  );

  const clearFilters = () => {
    setSearch("");
    update({
      q: null,
      category: null,
      direction: null,
      transfer: null,
      from: null,
      to: null,
      limit: null,
      offset: null,
    });
  };

  const csvHref = api.csvUrl({
    search: q || undefined,
    category: category || undefined,
    direction: direction || undefined,
    date_from: from || undefined,
    date_to: to || undefined,
  });

  const items = state.data?.items ?? [];
  const total = state.data?.total ?? 0;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Ledger"
        title="Transactions"
        description="Every line from your imported statements, searchable and re-categorizable."
        actions={
          <a className="btn btn--ghost" href={csvHref}>
            <Download size={15} aria-hidden="true" />
            Export CSV
          </a>
        }
      />

      <section className="card">
        <div className={styles.searchRow}>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search merchant, description, UPI reference…"
          />
          <span className={styles.searchHint}>
            {state.loading && !state.data
              ? "Searching…"
              : `${formatNumber(total)} matching`}
          </span>
        </div>

        <div className={styles.filterGrid}>
          <Field label="Category" htmlFor="filter-category">
            <CategorySelect
              id="filter-category"
              value={category}
              onChange={(value) => update({ category: value || null })}
              includeAll
            />
          </Field>

          <Field label="Type" htmlFor="filter-direction">
            <select
              id="filter-direction"
              className="select"
              value={direction}
              onChange={(event) => update({ direction: event.target.value || null })}
            >
              <option value="">All types</option>
              <option value="debit">Debits</option>
              <option value="credit">Credits</option>
            </select>
          </Field>

          <Field label="Transfers" htmlFor="filter-transfer">
            <select
              id="filter-transfer"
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

          <Field label="From" htmlFor="filter-from">
            <input
              id="filter-from"
              className="input"
              type="date"
              value={from}
              onChange={(event) => update({ from: event.target.value || null })}
            />
          </Field>

          <Field label="Until" htmlFor="filter-to">
            <input
              id="filter-to"
              className="input"
              type="date"
              value={to}
              onChange={(event) => update({ to: event.target.value || null })}
            />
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
            <label className={styles.pageSize} htmlFor="filter-limit">
              Rows
              <select
                id="filter-limit"
                className={`select ${styles.rowsSelect}`}
                value={limit}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  update({ limit: next === 25 ? null : next });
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
            <h2 className="card__title">Ledger</h2>
            <p className="card__hint">
              {state.data ? `${formatNumber(total)} transactions` : "Loading…"}
            </p>
          </div>
          {state.loading && state.data ? (
            <span className="badge badge--neutral">Updating…</span>
          ) : null}
        </header>

        {state.error ? (
          <ErrorBanner error={state.error} onRetry={state.reload} />
        ) : null}

        {state.loading && !state.data ? <SkeletonRows rows={8} /> : null}

        {!state.loading && items.length === 0 ? (
          <EmptyState
            icon={<Receipt size={22} />}
            title={hasFilters ? "No transactions match" : "No transactions yet"}
            description={
              hasFilters
                ? "Try clearing a filter or widening the date range."
                : "Import a statement to populate your ledger."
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
                    <th>Date</th>
                    <th>Description</th>
                    <th>Category</th>
                    <th>Type</th>
                    <th className="table__amount">Amount</th>
                    <th className="table__amount">Balance</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((transaction) => (
                    <tr key={transaction.id}>
                      <td className="num">{formatDate(transaction.txn_date)}</td>
                      <td>
                        <span className="table__primary">
                          {transaction.merchant_name}
                        </span>
                        <span className="table__secondary">
                          {transaction.description_normalized}
                        </span>
                        {transaction.upi_ref ? (
                          <span className="table__mono">{transaction.upi_ref}</span>
                        ) : null}
                        {transaction.is_transfer ? (
                          <span
                            className={`badge badge--blue ${styles.transferBadge}`}
                          >
                            Transfer
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <CategoryPill categoryKey={transaction.category_key} />
                      </td>
                      <td>
                        <span className="badge badge--neutral">
                          {transaction.direction}
                        </span>
                      </td>
                      <td className="table__amount">
                        <Money
                          paise={
                            transaction.direction === "debit"
                              ? -transaction.amount_paise
                              : transaction.amount_paise
                          }
                          signed
                        />
                      </td>
                      <td className="table__amount muted">
                        {formatINR(transaction.balance_paise)}
                      </td>
                      <td className="table__actions">
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setEditing(transaction)}
                          aria-label={`Edit ${transaction.merchant_name}`}
                        >
                          <Pencil size={13} aria-hidden="true" />
                          Edit
                        </button>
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
              label="transactions"
            />
          </>
        ) : null}
      </section>

      {editing ? (
        <TransactionEditor
          transaction={editing}
          onClose={() => setEditing(null)}
          onSaved={() => state.reload()}
        />
      ) : null}
    </div>
  );
}
