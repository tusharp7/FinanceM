import { Link } from "react-router-dom";

import { formatINR, monthName } from "../format";
import type { MonthlyPoint } from "../types";

/* ------------------------------------------------------------------ *
 * Daily spend sparkline
 * ------------------------------------------------------------------ */

export function Sparkline({
  points,
  label,
}: {
  points: { date: string; value: number }[];
  label: string;
}) {
  if (points.length === 0) {
    return <p className="chart-empty">No daily activity in this period.</p>;
  }

  const width = 640;
  const height = 136;
  const padX = 3;
  const padTop = 12;
  const padBottom = 14;
  const innerWidth = width - padX * 2;
  const innerHeight = height - padTop - padBottom;
  const max = Math.max(...points.map((point) => point.value), 1);
  const step = points.length > 1 ? innerWidth / (points.length - 1) : 0;

  const coordinates = points.map((point, index) => {
    const x =
      points.length === 1 ? padX + innerWidth / 2 : padX + index * step;
    const y = padTop + innerHeight - (point.value / max) * innerHeight;
    return [x, y] as const;
  });

  const line = coordinates
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
  const first = coordinates[0];
  const last = coordinates[coordinates.length - 1];
  const area = `${line} L${last[0].toFixed(1)},${height - padBottom} L${first[0].toFixed(1)},${height - padBottom} Z`;

  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <line
        className="sparkline__grid"
        x1={padX}
        y1={padTop + innerHeight / 2}
        x2={width - padX}
        y2={padTop + innerHeight / 2}
      />
      <line
        className="sparkline__grid"
        x1={padX}
        y1={height - padBottom}
        x2={width - padX}
        y2={height - padBottom}
      />
      <path className="sparkline__area" d={area} />
      <path className="sparkline__line" d={line} />
      {points.length === 1 ? (
        <circle cx={first[0]} cy={first[1]} r={3} fill="var(--accent)" />
      ) : null}
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 * Category donut
 * ------------------------------------------------------------------ */

export function DonutChart({
  slices,
  total,
  centerLabel,
  centerValue,
  size = 176,
  thickness = 24,
}: {
  slices: { key: string; value: number; color: string }[];
  total: number;
  centerLabel: string;
  centerValue: string;
  size?: number;
  thickness?: number;
}) {
  const center = size / 2;
  const radius = (size - thickness) / 2;
  const positive = slices.filter((slice) => slice.value > 0);
  const sum = positive.reduce((total, slice) => total + slice.value, 0) || total || 1;
  const segments = positive.map((slice, index) => {
    const before = positive
      .slice(0, index)
      .reduce((running, item) => running + item.value, 0);
    return {
      slice,
      share: (slice.value / sum) * 100,
      offset: (before / sum) * 100,
    };
  });

  return (
    <svg
      className="donut"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${centerLabel}: ${centerValue}`}
    >
      <circle
        className="donut__ring"
        cx={center}
        cy={center}
        r={radius}
        strokeWidth={thickness}
      />
      {segments.map(({ slice, share, offset }) => {
        const dash = Math.max(share - 1.2, 0);
        return (
          <circle
            key={slice.key}
            className="donut__slice"
            cx={center}
            cy={center}
            r={radius}
            stroke={slice.color}
            strokeWidth={thickness}
            pathLength={100}
            strokeDasharray={`${dash} ${100 - dash}`}
            strokeDashoffset={-offset}
            transform={`rotate(-90 ${center} ${center})`}
          >
            <title>{`${slice.key}: ${share.toFixed(1)}%`}</title>
          </circle>
        );
      })}
      <text
        className="donut__center-value"
        x={center}
        y={center - 2}
        textAnchor="middle"
        dominantBaseline="middle"
      >
        {centerValue}
      </text>
      <text
        className="donut__center-label"
        x={center}
        y={center + 15}
        textAnchor="middle"
        dominantBaseline="middle"
      >
        {centerLabel}
      </text>
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 * Monthly spending bars
 * ------------------------------------------------------------------ */

const AXIS_INTERVALS = 4;
const AXIS_FRACTIONS = Array.from(
  { length: AXIS_INTERVALS + 1 },
  (_, index) => 1 - index / AXIS_INTERVALS,
);
const NICE_STEPS = [1, 2, 2.5, 5, 10];

function niceAxisMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const rawStep = value / AXIS_INTERVALS;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step = NICE_STEPS.find((candidate) => candidate >= normalized) ?? 10;
  return step * magnitude * AXIS_INTERVALS;
}

export function MonthlySpendChart({
  data,
  average,
  monthHref,
}: {
  data: MonthlyPoint[];
  average: number;
  monthHref: (month: string) => string;
}) {
  if (data.length === 0) {
    return <p className="chart-empty">No monthly spending yet.</p>;
  }

  const peak = Math.max(...data.map((point) => point.spend_paise));
  const max = niceAxisMax(peak);
  const averageShare = average > 0 ? Math.min(average / max, 1) : null;

  return (
    <figure className="spend-chart">
      <div className="spend-chart__scroll">
        <div
          className="spend-chart__canvas"
          style={{ minWidth: Math.max(data.length * 58 + 70, 320) }}
        >
          <div className="spend-chart__axis" aria-hidden="true">
            {AXIS_FRACTIONS.map((fraction) => (
              <span
                key={fraction}
                style={{ top: `${(1 - fraction) * 100}%` }}
              >
                {formatINR(max * fraction, { compact: true })}
              </span>
            ))}
          </div>

          <div className="spend-chart__plot">
            <div className="spend-chart__grid" aria-hidden="true">
              {AXIS_FRACTIONS.map((fraction) => (
                <span
                  key={fraction}
                  className={`spend-chart__gridline${
                    fraction === 0 ? " spend-chart__gridline--base" : ""
                  }`}
                  style={{ top: `${(1 - fraction) * 100}%` }}
                />
              ))}
              {averageShare !== null ? (
                <span
                  className="spend-chart__average"
                  style={{ bottom: `${averageShare * 100}%` }}
                />
              ) : null}
            </div>

            <div className="spend-chart__groups">
              {data.map((point) => {
                const share = point.spend_paise / max;
                return (
                  <Link
                    key={point.month}
                    to={monthHref(point.month)}
                    className="spend-chart__group"
                    aria-label={`${monthName(point.month)}: spent ${formatINR(
                      point.spend_paise,
                    )}. View transactions.`}
                  >
                    <span className="spend-chart__field">
                      {point.spend_paise > 0 ? (
                        <>
                          <span
                            className="spend-chart__value"
                            style={{ bottom: `calc(${share * 100}% + 5px)` }}
                          >
                            {formatINR(point.spend_paise, { compact: true })}
                          </span>
                          <span
                            className={`spend-chart__bar${
                              point.spend_paise === peak
                                ? " spend-chart__bar--peak"
                                : ""
                            }`}
                            style={{ height: `${share * 100}%` }}
                          />
                        </>
                      ) : null}
                    </span>
                    <span className="spend-chart__month">
                      {monthName(point.month)}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <ul className="spend-list" aria-label="Monthly spending">
        {data.map((point) => {
          const share = point.spend_paise / max;
          return (
            <li key={point.month}>
              <Link
                to={monthHref(point.month)}
                className="spend-list__row"
                aria-label={`${monthName(point.month)}: spent ${formatINR(
                  point.spend_paise,
                )}. View transactions.`}
              >
                <span className="spend-list__month">
                  {monthName(point.month)}
                </span>
                <span className="spend-list__track">
                  {point.spend_paise > 0 ? (
                    <span
                      className={`spend-list__bar${
                        point.spend_paise === peak
                          ? " spend-list__bar--peak"
                          : ""
                      }`}
                      style={{ width: `${share * 100}%` }}
                    />
                  ) : null}
                </span>
                <span className="spend-list__value">
                  {formatINR(point.spend_paise, { compact: true })}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <figcaption className="spend-chart__caption">
        <span className="spend-chart__legend">
          <span className="spend-chart__legend-line" aria-hidden="true" />
          Monthly average {formatINR(average, { compact: true })}
        </span>
        <span>Select a month to view its transactions.</span>
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ *
 * Monthly bars
 * ------------------------------------------------------------------ */

export function MonthlyBars({ data }: { data: MonthlyPoint[] }) {
  if (data.length === 0) {
    return <p className="chart-empty">No monthly cash flow yet.</p>;
  }

  const max = Math.max(
    ...data.flatMap((point) => [point.spend_paise, point.income_paise]),
    1,
  );

  return (
    <div className="bars" role="img" aria-label="Monthly spending and income">
      {data.map((point) => (
        <div className="bars__group" key={point.month}>
          <div className="bars__plot">
            <span
              className="bars__bar bars__bar--spend"
              style={{ height: `${(point.spend_paise / max) * 100}%` }}
              title={`Spent ${formatINR(point.spend_paise)} in ${monthName(point.month)}`}
            />
            <span
              className="bars__bar bars__bar--income"
              style={{ height: `${(point.income_paise / max) * 100}%` }}
              title={`Received ${formatINR(point.income_paise)} in ${monthName(point.month)}`}
            />
          </div>
          <span className="bars__label">{monthName(point.month)}</span>
        </div>
      ))}
    </div>
  );
}
