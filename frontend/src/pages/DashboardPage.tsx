import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowRight, Calendar, Wallet } from "lucide-react";

import { api } from "../api";
import { DonutChart, MonthlyBars, MonthlySpendChart, Sparkline } from "../components/charts";
import {
  CategoryPill,
  EmptyState,
  ErrorBanner,
  Money,
  PageHeader,
  SegmentedControl,
  Skeleton,
  StatCard,
} from "../components/ui";
import {
  formatDate,
  formatDateShort,
  formatINR,
  formatNumber,
  formatPercent,
  monthName,
} from "../format";
import { useMeta } from "../lib/meta-context";
import { useApi } from "../lib/useApi";
import type { MonthlyPoint, Summary } from "../types";
import styles from "./DashboardPage.module.css";

const PRESETS = [
  { value: "month", label: "This month" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "year", label: "This year" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom" },
];

function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

function fillMonthlyGaps(points: MonthlyPoint[]): MonthlyPoint[] {
  if (points.length === 0) return [];
  const sorted = [...points].sort((left, right) =>
    left.month.localeCompare(right.month),
  );
  const known = new Map(sorted.map((point) => [point.month, point]));
  const [startYear, startMonth] = sorted[0].month.split("-").map(Number);
  const [endYear, endMonth] = sorted[sorted.length - 1].month
    .split("-")
    .map(Number);

  const filled: MonthlyPoint[] = [];
  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    filled.push(
      known.get(key) ?? {
        month: key,
        label: monthName(key),
        spend_paise: 0,
        income_paise: 0,
        net_paise: 0,
      },
    );
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return filled;
}

function monthHref(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return `/transactions?from=${month}-01&to=${month}-${String(lastDay).padStart(2, "0")}`;
}

function resolveRange(
  period: string,
  from: string,
  to: string,
): { date_from?: string; date_to?: string } {
  const today = new Date();
  switch (period) {
    case "30d":
      return { date_from: daysAgo(-29), date_to: isoDate(today) };
    case "90d":
      return { date_from: daysAgo(-89), date_to: isoDate(today) };
    case "year":
      return {
        date_from: isoDate(new Date(today.getFullYear(), 0, 1)),
        date_to: isoDate(today),
      };
    case "all":
      return {};
    case "custom":
      return {
        ...(from ? { date_from: from } : {}),
        ...(to ? { date_to: to } : {}),
      };
    case "month":
    default:
      return {
        date_from: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)),
        date_to: isoDate(today),
      };
  }
}

export function DashboardPage() {
  const { meta } = useMeta();
  const [params, setParams] = useSearchParams();

  const period = params.get("period") ?? "all";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";

  const range = useMemo(() => resolveRange(period, from, to), [period, from, to]);
  const { data, error, loading, reload } = useApi(
    `overview:${range.date_from ?? "*"}:${range.date_to ?? "*"}`,
    () => api.overview(range),
  );

  const setQuery = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next, { replace: true });
  };

  const choosePreset = (value: string) => {
    setQuery((next) => {
      next.set("period", value);
      if (value !== "custom") {
        next.delete("from");
        next.delete("to");
      }
    });
  };

  const setCustomDate = (key: "from" | "to", value: string) => {
    setQuery((next) => {
      next.set("period", "custom");
      if (value) next.set(key, value);
      else next.delete(key);
    });
  };

  const summary = data?.summary ?? null;
  const previous = data?.previous ?? null;
  const daily = data?.daily ?? [];
  const monthly = data?.monthly;
  const categories = data?.categories ?? [];
  const merchants = data?.merchants ?? [];
  const recurring = data?.recurring ?? [];
  const movers = data?.movers ?? [];
  const insights = data?.insights ?? [];
  const recent = data?.recent ?? [];

  const hasLedger =
    (meta?.stats.transactions ?? 0) > 0 || (summary?.transaction_count ?? 0) > 0;
  const showOnboarding = !loading && !error && !hasLedger;

  const deltaFor = (key: keyof Summary) => {
    if (!summary || !previous) return null;
    const prior = previous[key];
    if (!prior) return null;
    return (summary[key] - prior) / Math.abs(prior);
  };

  const totalSpend = summary?.spend_paise ?? 0;
  const peak = daily.length
    ? Math.max(...daily.map((point) => point.spend_paise))
    : 0;
  const dailyPoints = daily
    .slice(-120)
    .map((point) => ({ date: point.date, value: point.spend_paise }));

  const monthlySeries = useMemo(() => fillMonthlyGaps(monthly ?? []), [monthly]);

  const monthlyStats = useMemo(() => {
    if (monthlySeries.length === 0) return null;

    let total = 0;
    let highest = monthlySeries[0];
    let lowest = monthlySeries[0];
    for (const point of monthlySeries) {
      total += point.spend_paise;
      if (point.spend_paise > highest.spend_paise) highest = point;
      if (point.spend_paise < lowest.spend_paise) lowest = point;
    }

    const latest = monthlySeries[monthlySeries.length - 1];
    const prior =
      monthlySeries.length > 1 ? monthlySeries[monthlySeries.length - 2] : null;
    const change =
      prior && prior.spend_paise > 0
        ? (latest.spend_paise - prior.spend_paise) / prior.spend_paise
        : null;

    return {
      total,
      average: Math.round(total / monthlySeries.length),
      highest,
      lowest,
      latest,
      prior,
      priorLabel: prior ? monthName(prior.month) : null,
      change,
    };
  }, [monthlySeries]);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="A local read on spending, income, and the merchants behind them."
        actions={
          <Link className="btn btn--primary" to="/import">
            Import statement
          </Link>
        }
      />

      <div className={styles.periodBar}>
        <SegmentedControl
          options={PRESETS}
          value={period}
          onChange={choosePreset}
          label="Reporting period"
        />
        {period === "custom" ? (
          <div className={styles.customRange}>
            <input
              className="input"
              type="date"
              value={from}
              onChange={(event) => setCustomDate("from", event.target.value)}
              aria-label="From date"
            />
            <span>to</span>
            <input
              className="input"
              type="date"
              value={to}
              onChange={(event) => setCustomDate("to", event.target.value)}
              aria-label="To date"
            />
          </div>
        ) : (
          <span className={styles.periodLabel}>
            <Calendar size={13} aria-hidden="true" />
            {data?.period.label ?? "Loading…"}
          </span>
        )}
      </div>

      {error ? <ErrorBanner error={error} onRetry={reload} /> : null}

      {loading && !data ? (
        <>
          <div className={styles.statsGrid}>
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="skeleton--card" />
            ))}
          </div>
          <div className={styles.split}>
            <Skeleton height={310} />
            <Skeleton height={310} />
          </div>
          <div className={styles.split}>
            <Skeleton height={270} />
            <Skeleton height={270} />
          </div>
        </>
      ) : null}

      {showOnboarding ? (
        <section className="card">
          <EmptyState
            icon={<Wallet size={22} />}
            title="Start your local ledger"
            description="Import an SBI statement to see spending trends, category breakdowns, recurring payments, and merchant insights. Everything stays on this machine."
            action={
              <Link className="btn btn--primary" to="/import">
                Import a statement
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            }
          />
          <div className={styles.onboardingNotes}>
            <span>Encrypted XLSX</span>
            <span>Duplicate-aware imports</span>
            <span>Local SQLite ledger</span>
          </div>
        </section>
      ) : null}

      {!showOnboarding && !loading && summary && summary.transaction_count === 0 ? (
        <section className="card">
          <EmptyState
            icon={<Calendar size={22} />}
            title="Nothing in this period"
            description="Try a wider date range or step back to all time to see everything you have imported."
            action={
              period !== "all" ? (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => choosePreset("all")}
                >
                  View all time
                </button>
              ) : undefined
            }
          />
        </section>
      ) : null}

      {summary && summary.transaction_count > 0 ? (
        <>
          <section className={styles.statsGrid} aria-label="Period summary">
            <StatCard
              label="Spent"
              value={formatINR(summary.spend_paise)}
              hint={`${formatNumber(summary.transaction_count)} transactions`}
              delta={deltaFor("spend_paise")}
              invertDelta
            />
            <StatCard
              label="Received"
              value={formatINR(summary.income_paise)}
              hint="Credits this period"
              delta={deltaFor("income_paise")}
            />
            <StatCard
              label="Net saved"
              value={formatINR(summary.net_paise, { signed: true })}
              hint="Income minus spending"
              tone={summary.net_paise >= 0 ? "positive" : "negative"}
            />
            <StatCard
              label="Savings rate"
              value={formatPercent(summary.savings_rate, 1)}
              hint="Of income kept"
            />
          </section>

          {summary.uncategorized_count > 0 ? (
            <div className="callout">
              <span className="callout__icon">
                <AlertCircle size={18} aria-hidden="true" />
              </span>
              <div className="callout__body">
                <span className="callout__title">
                  {summary.uncategorized_count} payment
                  {summary.uncategorized_count === 1 ? "" : "s"} need a category
                </span>
                <span>
                  {formatINR(summary.uncategorized_paise)} is sitting in Uncategorized.
                </span>
              </div>
              <Link
                className="btn btn--ghost btn--sm callout__action"
                to="/transactions?category=uncategorized"
              >
                Review
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          ) : null}

          <div className={styles.split}>
            <section className={`card ${styles.chartCard}`}>
              <header className="card__header">
                <div>
                  <h2 className="card__title">Daily spend</h2>
                  <p className="card__hint">
                    {daily.length > 120
                      ? "Most recent 120 days with activity"
                      : "Debits by day, transfers excluded"}
                  </p>
                </div>
                <div className={styles.chartMetric}>
                  <span>Peak day</span>
                  <strong>{formatINR(peak, { compact: true })}</strong>
                </div>
              </header>
              <Sparkline
                points={dailyPoints}
                label={`Daily spending across ${daily.length} days`}
              />
              {daily.length > 0 ? (
                <div className={styles.chartFoot}>
                  <span>{formatDateShort(daily[0].date)}</span>
                  <span>{formatDateShort(daily[daily.length - 1].date)}</span>
                </div>
              ) : null}
            </section>

            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Where it goes</h2>
                  <p className="card__hint">Spending by category</p>
                </div>
                <span className="badge badge--neutral">
                  {categories.length} categor{categories.length === 1 ? "y" : "ies"}
                </span>
              </header>
              {categories.length > 0 ? (
                <div className={styles.categorySplit}>
                  <DonutChart
                    slices={categories.map((category) => ({
                      key: category.label,
                      value: category.spend_paise,
                      color: category.color,
                    }))}
                    total={totalSpend}
                    centerLabel="spent"
                    centerValue={formatINR(totalSpend, { compact: true })}
                  />
                  <div className={styles.categoryList}>
                    {categories.slice(0, 6).map((category) => (
                      <Link
                        key={category.key}
                        className={styles.categoryRow}
                        to={`/transactions?category=${encodeURIComponent(category.key)}`}
                      >
                        <span
                          className={styles.categoryDot}
                          style={{ background: category.color }}
                          aria-hidden="true"
                        />
                        <span className={styles.categoryName}>
                          <span className={styles.categoryLabel}>{category.label}</span>
                          <span className={styles.categoryBar}>
                            <span
                              style={{
                                width: `${Math.max(category.share * 100, 2)}%`,
                                background: category.color,
                              }}
                            />
                          </span>
                        </span>
                        <span className={styles.categoryAmount}>
                          <span>{formatINR(category.spend_paise, { compact: true })}</span>
                          <span className={styles.categoryShare}>
                            {formatPercent(category.share)}
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="chart-empty">No spending in this period.</p>
              )}
            </section>
          </div>

          <div className={styles.split}>
            <section className={`card ${styles.chartCard}`}>
              <header className="card__header">
                <div>
                  <h2 className="card__title">Cash flow</h2>
                  <p className="card__hint">Monthly credits and debits</p>
                </div>
                <div className="legend">
                  <span className="legend__item">
                    <span
                      className="legend__dot"
                      style={{ background: "var(--accent)" }}
                      aria-hidden="true"
                    />
                    Spent
                  </span>
                  <span className="legend__item">
                    <span
                      className="legend__dot"
                      style={{ background: "var(--green)" }}
                      aria-hidden="true"
                    />
                    Received
                  </span>
                </div>
              </header>
              <MonthlyBars data={monthly ?? []} />
            </section>

            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Top merchants</h2>
                  <p className="card__hint">By amount spent</p>
                </div>
              </header>
              {merchants.length > 0 ? (
                <div className={styles.rankList}>
                  {merchants.slice(0, 5).map((merchant, index) => (
                    <div key={merchant.key} className={styles.rankRow}>
                      <span className={styles.rank} aria-hidden="true">
                        {index + 1}
                      </span>
                      <div className={styles.rankMain}>
                        <strong>{merchant.name}</strong>
                        <span>
                          {merchant.count} payment{merchant.count === 1 ? "" : "s"} ·{" "}
                          {formatDate(merchant.last_date)}
                        </span>
                      </div>
                      <span className={styles.rankValue}>
                        {formatINR(merchant.spend_paise, { compact: true })}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="chart-empty">No merchant activity yet.</p>
              )}
              <div className="card__footer">
                <Link className={styles.textLink} to="/merchants">
                  All merchants
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </section>
          </div>

          <section className="card">
            <header className="card__header">
              <div>
                <h2 className="card__title">Spending by month</h2>
                <p className="card__hint">
                  Debits excluding transfers, grouped by calendar month
                </p>
              </div>
              <span className="badge badge--neutral">
                {monthlySeries.length} month
                {monthlySeries.length === 1 ? "" : "s"}
              </span>
            </header>

            {monthlyStats && monthlyStats.total > 0 ? (
              <>
                <dl className={styles.monthlyStats}>
                  <div>
                    <dt>Monthly average</dt>
                    <dd>{formatINR(monthlyStats.average)}</dd>
                  </div>
                  <div>
                    <dt>Highest month</dt>
                    <dd>
                      {formatINR(monthlyStats.highest.spend_paise, {
                        compact: true,
                      })}
                      <span className={styles.monthlyStatMeta}>
                        {monthName(monthlyStats.highest.month)}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Lowest month</dt>
                    <dd>
                      {formatINR(monthlyStats.lowest.spend_paise, {
                        compact: true,
                      })}
                      <span className={styles.monthlyStatMeta}>
                        {monthName(monthlyStats.lowest.month)}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Latest month</dt>
                    <dd>
                      {formatINR(monthlyStats.latest.spend_paise, {
                        compact: true,
                      })}
                      <span className={styles.monthlyStatMeta}>
                        {monthlyStats.prior === null ? (
                          "No prior month"
                        ) : monthlyStats.change === null ? (
                          "No prior spending"
                        ) : (
                          <span
                            className={
                              monthlyStats.change > 0
                                ? styles.monthlyDeltaUp
                                : monthlyStats.change < 0
                                  ? styles.monthlyDeltaDown
                                  : styles.monthlyDeltaFlat
                            }
                          >
                            {monthlyStats.change > 0 ? "+" : ""}
                            {formatPercent(monthlyStats.change, 1)} vs{" "}
                            {monthlyStats.priorLabel}
                          </span>
                        )}
                      </span>
                    </dd>
                  </div>
                </dl>

                <MonthlySpendChart
                  data={monthlySeries}
                  average={monthlyStats.average}
                  monthHref={monthHref}
                />
              </>
            ) : (
              <p className="chart-empty">No debit spending in this period.</p>
            )}
          </section>

          <div className={styles.halves}>
            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Recurring payments</h2>
                  <p className="card__hint">Steady charges detected in this period</p>
                </div>
              </header>
              {recurring.length > 0 ? (
                <ul className={styles.plainList}>
                  {recurring.map((item) => (
                    <li key={item.merchant_key} className={styles.listRow}>
                      <div className={styles.listMain}>
                        <strong>{item.name}</strong>
                        <span className={styles.cadence}>{item.cadence}</span>
                      </div>
                      <div className={styles.listMeta}>
                        <strong>{formatINR(item.average_paise)}</strong>
                        <span>Next {formatDate(item.next_expected)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="chart-empty">No recurring payments detected yet.</p>
              )}
            </section>

            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Categories on the move</h2>
                  <p className="card__hint">Largest month-on-month increases</p>
                </div>
              </header>
              {movers.length > 0 ? (
                <div>
                  {movers.map((mover) => (
                    <div key={mover.category_key} className={styles.moverRow}>
                      <div className={styles.moverMain}>
                        <strong>{mover.label}</strong>
                        <span>
                          Was {formatINR(mover.previous_paise, { compact: true })}
                        </span>
                      </div>
                      <div className={styles.moverValue}>
                        <span className="badge badge--amber">
                          +{formatPercent(mover.change_pct)}
                        </span>
                        <span>{formatINR(mover.current_paise, { compact: true })}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="chart-empty">No significant category shifts.</p>
              )}
            </section>
          </div>

          {insights.length > 0 ? (
            <section className="card">
              <header className="card__header">
                <div>
                  <h2 className="card__title">Insights</h2>
                  <p className="card__hint">Small observations from this period</p>
                </div>
              </header>
              <div className={styles.insightGrid}>
                {insights.map((insight) => (
                  <article
                    key={insight.id}
                    className={`${styles.insight}${
                      insight.tone === "positive"
                        ? ` ${styles.insightPositive}`
                        : insight.tone === "warning"
                          ? ` ${styles.insightWarning}`
                          : ""
                    }`}
                  >
                    <div className={styles.insightHead}>
                      <h3>{insight.title}</h3>
                      {insight.value ? (
                        <span className={styles.insightValue}>{insight.value}</span>
                      ) : null}
                    </div>
                    <p>{insight.body}</p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <section className="card">
            <header className="card__header">
              <div>
                <h2 className="card__title">Recent activity</h2>
                <p className="card__hint">Latest transactions in this period</p>
              </div>
              <Link className={styles.textLink} to="/transactions">
                View all
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </header>
            {recent.length > 0 ? (
              <div className={styles.recentList}>
                {recent.map((transaction) => (
                  <div key={transaction.id} className={styles.recentRow}>
                    <span className={styles.recentDate}>
                      {formatDateShort(transaction.txn_date)}
                    </span>
                    <div className={styles.recentMain}>
                      <strong>{transaction.merchant_name}</strong>
                      <span>{transaction.description_normalized}</span>
                    </div>
                    <CategoryPill categoryKey={transaction.category_key} />
                    <Money
                      paise={
                        transaction.direction === "debit"
                          ? -transaction.amount_paise
                          : transaction.amount_paise
                      }
                      signed
                      className={styles.recentAmount}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="chart-empty">No transactions in this period.</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
