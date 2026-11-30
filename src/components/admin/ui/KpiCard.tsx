import React from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { AnimatedNumber } from "./AnimatedNumber";

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] },
  },
};

export type KpiTone = "accent" | "positive" | "negative" | "neutral";

export interface KpiDelta {
  /** Signed change vs. the comparison period. */
  value: number;
  /** Human readable magnitude, e.g. "₱1,240.00" or "12.4%". */
  display: string;
  /** Optional label after the delta, e.g. "vs yesterday". */
  caption?: string;
}

interface Props {
  label: string;
  value: number;
  /** Formats the metric value (money, count, percent...). */
  format?: (n: number) => string;
  /** Sub-label under the value ("Today", "Per ticket", "In kitchen"). */
  subLabel?: string;
  /** Delta vs. the comparison period. Omit to hide. */
  delta?: KpiDelta | null;
  /** "hero" is the oversized Total Revenue card; "compact" is a small tile. */
  variant?: "hero" | "compact";
  tone?: KpiTone;
  /** Key that replays the count-up when the operator changes the period. */
  animateKey?: string | number;
  /** Icon rendered next to the label. */
  icon?: React.ReactNode;
  className?: string;
}

const TONE_CLASS: Record<KpiTone, string> = {
  accent: "text-erl-accent",
  positive: "text-erl-success",
  negative: "text-erl-danger",
  neutral: "text-erl-text-primary",
};

/**
 * KPI readout used across the admin workspace.
 *
 * - Numeric value animates on mount / explicit period change only.
 * - Delta is semantically coloured: green = positive, red = negative.
 */
export const KpiCard: React.FC<Props> = ({
  label,
  value,
  format = (n) => n.toLocaleString("en-PH"),
  subLabel,
  delta,
  variant = "compact",
  tone = "accent",
  animateKey,
  icon,
  className,
}) => {
  const reduceMotion = useReducedMotion();
  const isHero = variant === "hero";
  const deltaPositive = (delta?.value ?? 0) >= 0;

  return (
    <motion.div
      className={`admin-kpi ${isHero ? "admin-kpi--hero" : "admin-kpi--compact"} ${className ?? ""}`}
      variants={reduceMotion ? undefined : cardVariants}
    >
      <div className="admin-kpi-head">
        <span className="admin-kpi-label">{label}</span>
        {icon ? <span className="admin-kpi-icon">{icon}</span> : null}
      </div>

      <AnimatedNumber
        value={value}
        format={format}
        animateKey={animateKey}
        className={`admin-kpi-value ${isHero ? "admin-kpi-value--hero" : ""} ${TONE_CLASS[tone]}`}
      />

      <div className="admin-kpi-foot">
        {subLabel ? <span className="admin-kpi-sub">{subLabel}</span> : null}
        {delta ? (
          <span
            className={`admin-delta ${deltaPositive ? "is-positive" : "is-negative"}`}
            title={delta.caption ? `${delta.display} ${delta.caption}` : delta.display}
          >
            <span aria-hidden="true" className="admin-delta-arrow">
              {deltaPositive ? "▲" : "▼"}
            </span>
            <span className="num">{delta.display}</span>
            {delta.caption ? <span className="admin-delta-caption">{delta.caption}</span> : null}
          </span>
        ) : null}
      </div>
    </motion.div>
  );
};
