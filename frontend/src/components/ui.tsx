import type { ReactNode } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Search,
} from "lucide-react";

import { ApiError } from "../api";
import { formatINR, formatNumber, formatPercent } from "../format";
import { useMeta } from "../lib/meta-context";

/* ------------------------------------------------------------------ *
 * Page header
 * ------------------------------------------------------------------ */

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header__text">
        {eyebrow ? <span className="page-eyebrow">{eyebrow}</span> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-subtitle">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

/* ------------------------------------------------------------------ *
 * Money
 * ------------------------------------------------------------------ */

export function Money({
  paise,
  signed = false,
  compact = false,
  className,
}: {
  paise: number | null | undefined;
  signed?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const tone =
    paise === null || paise === undefined
      ? ""
      : paise > 0
        ? " money--pos"
        : paise < 0
          ? " money--neg"
          : "";
  return (
    <span className={`money${tone}${className ? ` ${className}` : ""}`}>
      {formatINR(paise, { signed, compact })}
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Badges & category pills
 * ------------------------------------------------------------------ */

const STATUS_TONES: Record<string, string> = {
  valid: "green",
  warning: "amber",
  duplicate: "amber",
  error: "red",
  committed: "green",
  preview: "blue",
  imported: "green",
};

function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function StatusBadge({ status, title }: { status: string; title?: string }) {
  const tone = STATUS_TONES[status] ?? "neutral";
  return (
    <span className={`badge badge--${tone}`} title={title}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "green" | "amber" | "red" | "blue" | "neutral" | "clay";
  children: ReactNode;
}) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

export function CategoryPill({ categoryKey }: { categoryKey: string }) {
  const { meta } = useMeta();
  const category = meta?.categories.find((item) => item.key === categoryKey);
  return (
    <span className="pill" title={categoryKey}>
      <span
        className="pill__dot"
        style={{ background: category?.color ?? "var(--faint)" }}
        aria-hidden="true"
      />
      {category?.label ?? humanize(categoryKey)}
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Category select
 * ------------------------------------------------------------------ */

const CATEGORY_GROUPS = [
  { kind: "expense", label: "Expenses" },
  { kind: "income", label: "Income" },
  { kind: "transfer", label: "Transfers" },
];

export function CategorySelect({
  id,
  value,
  onChange,
  includeAll = false,
  allLabel = "All categories",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  includeAll?: boolean;
  allLabel?: string;
}) {
  const { meta } = useMeta();
  const categories = meta?.categories ?? [];
  const known = categories.some((category) => category.key === value);

  return (
    <select
      id={id}
      className="select"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {includeAll ? <option value="">{allLabel}</option> : null}
      {!known && value ? <option value={value}>{humanize(value)}</option> : null}
      {CATEGORY_GROUPS.map((group) => {
        const items = categories.filter((category) => category.kind === group.kind);
        if (items.length === 0) return null;
        return (
          <optgroup key={group.kind} label={group.label}>
            {items.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
}

/* ------------------------------------------------------------------ *
 * Stat card
 * ------------------------------------------------------------------ */

export function StatCard({
  label,
  value,
  hint,
  delta,
  invertDelta = false,
  tone = "default",
  compact = false,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  delta?: number | null;
  invertDelta?: boolean;
  tone?: "default" | "positive" | "negative";
  compact?: boolean;
}) {
  const shownDelta =
    delta !== null && delta !== undefined && Number.isFinite(delta) ? delta : null;
  const rising = shownDelta !== null && shownDelta > 0;
  const good = invertDelta ? !rising : rising;

  return (
    <article className="stat-card">
      <span className="stat-card__label">{label}</span>
      <span
        className={`stat-card__value${
          compact ? " stat-card__value--small" : ""
        }${
          tone === "positive"
            ? " stat-card__value--positive"
            : tone === "negative"
              ? " stat-card__value--negative"
              : ""
        }`}
      >
        {value}
      </span>
      <div className="stat-card__foot">
        {shownDelta !== null ? (
          <span className={`stat-card__delta ${good ? "is-good" : "is-bad"}`}>
            {rising ? (
              <ArrowUpRight size={12} aria-hidden="true" />
            ) : (
              <ArrowDownRight size={12} aria-hidden="true" />
            )}
            {formatPercent(Math.abs(shownDelta), 1)}
          </span>
        ) : null}
        {hint ? <span className="stat-card__hint">{hint}</span> : null}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ *
 * Feedback
 * ------------------------------------------------------------------ */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty__icon">{icon ?? <Inbox size={22} aria-hidden="true" />}</span>
      <h3 className="empty__title">{title}</h3>
      {description ? <p className="empty__body">{description}</p> : null}
      {action ? <div className="empty__action">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  error,
  onRetry,
}: {
  error: Error;
  onRetry?: () => void;
}) {
  const code = error instanceof ApiError ? error.code : null;
  return (
    <div className="error-banner" role="alert">
      <span className="error-banner__icon">
        <AlertCircle size={18} aria-hidden="true" />
      </span>
      <div className="error-banner__content">
        <span>{error.message}</span>
        {code ? <span className="error-banner__code">{code}</span> : null}
      </div>
      {onRetry ? (
        <button type="button" className="btn btn--subtle btn--sm" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Loading
 * ------------------------------------------------------------------ */

export function Skeleton({
  width,
  height,
  className,
}: {
  width?: string | number;
  height?: string | number;
  className?: string;
}) {
  return (
    <span
      className={`skeleton${className ? ` ${className}` : ""}`}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton-rows" aria-label="Loading" role="status">
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} height={34} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Controls
 * ------------------------------------------------------------------ */

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label?: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      {label ? (
        <label className="field__label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {hint ? <span className="field__hint">{hint}</span> : null}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <div className="search">
      <Search size={16} className="search__icon" aria-hidden="true" />
      <input
        className="input"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
      />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`switch${checked ? " switch--on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch__track" aria-hidden="true">
        <span className="switch__thumb" />
      </span>
      <span className="switch__text">
        <span className="switch__label">{label}</span>
        {description ? <span className="switch__desc">{description}</span> : null}
      </span>
    </button>
  );
}

export function SegmentedControl({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`segmented__btn${
            option.value === value ? " segmented__btn--active" : ""
          }`}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Pagination
 * ------------------------------------------------------------------ */

export function Pagination({
  total,
  limit,
  offset,
  onChange,
  label = "results",
}: {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
  label?: string;
}) {
  if (total <= 0) return null;
  const start = Math.min(offset + 1, total);
  const end = Math.min(offset + limit, total);

  return (
    <div className="pagination">
      <span className="pagination__info">
        Showing <strong className="num">{formatNumber(start)}</strong>–
        <strong className="num">{formatNumber(end)}</strong> of{" "}
        <strong className="num">{formatNumber(total)}</strong> {label}
      </span>
      <div className="pagination__buttons">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={offset <= 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          <ChevronLeft size={15} aria-hidden="true" />
          Previous
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={end >= total}
          onClick={() => onChange(offset + limit)}
        >
          Next
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
