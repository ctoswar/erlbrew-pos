import React, { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { formatCurrency } from "../../utils";

export interface HourlyPoint {
  hour: number;
  revenue: number;
  count: number;
}

interface Props {
  /** Today's hourly buckets. */
  data: HourlyPoint[];
  /** Yesterday's hourly buckets, for the faint comparison line. */
  compare?: HourlyPoint[];
  /** Increments when the operator changes the period (replays the draw-in). */
  animateKey?: string | number;
  /** Accessible label for the chart. */
  label?: string;
}

const W = 680;
const H = 210;
const PAD = { top: 14, right: 10, bottom: 26, left: 46 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

const hourLabel = (hour: number) => {
  const h12 = hour > 12 ? hour - 12 : hour;
  return `${h12}${hour >= 12 ? "p" : "a"}`;
};

const compactMoney = (n: number) => {
  if (n >= 1000) return `₱${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return `₱${Math.round(n)}`;
};

/**
 * Hourly revenue chart.
 *
 * - Bars grow up from the baseline (scaleY 0 → 1) on mount / period change.
 * - A faint "yesterday" line is drawn in via `pathLength`.
 * - Data refreshed by a background sync updates instantly: the bar heights
 *   are plain SVG attributes, and only the mount-time transform animates.
 */
export const HourlySalesChart: React.FC<Props> = ({
  data,
  compare,
  animateKey = 0,
  label = "Hourly revenue",
}) => {
  const reduceMotion = useReducedMotion();

  const { max, ticks, points, comparePath, barWidth } = useMemo(() => {
    const values = data.map((d) => d.revenue);
    (compare ?? []).forEach((d) => values.push(d.revenue));
    const rawMax = Math.max(...values, 1);
    const niceMax = Math.ceil(rawMax / 100) * 100 || 100;
    const maxValue = Math.max(niceMax, 100);

    const step = PLOT_W / Math.max(data.length, 1);
    const bar = Math.max(4, Math.min(22, step * 0.55));

    const scale = (v: number) => PLOT_H - (v / maxValue) * PLOT_H;

    const barPoints = data.map((d, i) => ({
      ...d,
      x: PAD.left + i * step + (step - bar) / 2,
      w: bar,
      y: PAD.top + scale(d.revenue),
      h: Math.max(d.revenue > 0 ? 2 : 0, (d.revenue / maxValue) * PLOT_H),
    }));

    const comparePoints = (compare ?? []).map((d, i) => ({
      x: PAD.left + i * step + step / 2,
      y: PAD.top + scale(d.revenue),
    }));

    const path = comparePoints.length
      ? comparePoints
          .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
          .join(" ")
      : "";

    const tickValues = [0, 0.5, 1].map((ratio) => maxValue * ratio);

    return {
      max: maxValue,
      ticks: tickValues,
      points: barPoints,
      comparePath: path,
      barWidth: bar,
    };
  }, [data, compare]);

  const hasCompare = Boolean(compare && compare.length > 0 && compare.some((c) => c.revenue > 0));

  return (
    <div className="admin-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="admin-chart-frame"
        role="img"
        aria-label={label}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id="hourly-bar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-revenue)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--chart-revenue)" stopOpacity="0.45" />
          </linearGradient>
        </defs>

        {/* Gridlines + y axis */}
        {ticks.map((tick, i) => {
          const y = PAD.top + PLOT_H - (tick / max) * PLOT_H;
          return (
            <g key={i}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y}
                y2={y}
                stroke="var(--chart-grid)"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y + 3}
                textAnchor="end"
                fontSize={12}
                fill="var(--chart-axis)"
                style={{ fontVariantNumeric: "lining-nums tabular-nums" }}
              >
                {compactMoney(tick)}
              </text>
            </g>
          );
        })}

        {/* Yesterday comparison line */}
        {hasCompare ? (
          <motion.path
            key={`compare-${animateKey}`}
            d={comparePath}
            fill="none"
            stroke="var(--chart-compare)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            strokeLinecap="round"
            initial={reduceMotion ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
          />
        ) : null}

        {/* Bars */}
        <g key={`bars-${animateKey}`}>
          {points.map((point, i) => (
            <motion.rect
              key={point.hour}
              x={point.x}
              y={point.y}
              width={barWidth}
              height={point.h}
              rx={Math.min(3, barWidth / 3)}
              fill="url(#hourly-bar)"
              initial={reduceMotion ? false : { scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{
                duration: reduceMotion ? 0 : 0.28,
                delay: reduceMotion ? 0 : i * 0.012,
                ease: [0.16, 1, 0.3, 1],
              }}
              style={{ transformBox: "fill-box", transformOrigin: "bottom" }}
            >
              <title>
                {`${hourLabel(point.hour)} — ${formatCurrency(point.revenue)} (${point.count} orders)`}
              </title>
            </motion.rect>
          ))}
        </g>

        {/* Baseline */}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + PLOT_H}
          y2={PAD.top + PLOT_H}
          stroke="var(--color-border-medium)"
          strokeWidth={1}
        />

        {/* X axis labels */}
        {points.map((point, i) =>
          i % 3 === 0 || i === points.length - 1 ? (
            <text
              key={`x-${point.hour}`}
              x={point.x + barWidth / 2}
              y={H - 8}
              textAnchor="middle"
              fontSize={12}
              fill="var(--chart-axis)"
            >
              {hourLabel(point.hour)}
            </text>
          ) : null
        )}
      </svg>

      <div className="admin-legend">
        <span className="admin-legend-item">
          <span
            className="admin-legend-swatch"
            style={{ background: "var(--chart-revenue)" }}
            aria-hidden="true"
          />
          Today
        </span>
        {hasCompare ? (
          <span className="admin-legend-item" style={{ color: "var(--chart-compare)" }}>
            <span className="admin-legend-swatch admin-legend-swatch--dashed" aria-hidden="true" />
            <span style={{ color: "var(--admin-text-muted)" }}>Yesterday</span>
          </span>
        ) : null}
      </div>
    </div>
  );
};
