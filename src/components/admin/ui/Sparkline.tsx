import React, { useId } from "react";

interface Props {
  /** Series values, oldest → newest. */
  values: number[];
  width?: number;
  height?: number;
  /** CSS colour for the stroke. */
  color?: string;
  /** Accessible description. */
  label?: string;
  /** Index of the point to emphasize (defaults to the last point). */
  highlightIndex?: number;
  className?: string;
}

/**
 * Tiny inline sparkline (no axes, no library) for table rows.
 * Renders a flat baseline when there is nothing meaningful to draw.
 */
export const Sparkline: React.FC<Props> = ({
  values,
  width = 72,
  height = 22,
  color = "rgb(var(--color-accent))",
  label,
  highlightIndex,
  className,
}) => {
  const gradientId = useId();
  const points = values.filter((v) => Number.isFinite(v));

  if (points.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className={className}
        role="img"
        aria-label={label ?? "No trend available"}
      >
        <line
          x1={2}
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke="rgb(var(--color-border-medium))"
          strokeWidth={1.5}
          strokeDasharray="2 3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const step = (width - 4) / (points.length - 1);

  const coords = points.map((v, i) => {
    const x = 2 + i * step;
    const y = height - 3 - ((v - min) / span) * (height - 6);
    return [x, y] as const;
  });

  const line = coords.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const area = `2,${height - 2} ${line} ${(width - 2).toFixed(2)},${height - 2}`;
  const activeIndex = Math.min(
    Math.max(highlightIndex ?? coords.length - 1, 0),
    coords.length - 1,
  );
  const [activeX, activeY] = coords[activeIndex];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role="img"
      aria-label={label ?? "Trend"}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gradientId})`} />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={activeX} cy={activeY} r={2.2} fill={color} />
    </svg>
  );
};
