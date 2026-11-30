import React from "react";
import { motion, useReducedMotion } from "motion/react";

export type StatChipTone = "danger" | "accent" | "positive" | "neutral";

interface Props {
  /** Main chip text, e.g. "14 low stock". */
  children: React.ReactNode;
  /** Leading icon. */
  icon?: React.ReactNode;
  tone?: StatChipTone;
  onClick?: () => void;
  /** Trailing affordance, e.g. a chevron. */
  trailing?: React.ReactNode;
  title?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Slim, clickable alert chip.
 *
 * Replaces the old full-width banners: the operator gets a compact, always
 * readable summary and can open the full list in a drawer.
 */
export const StatChip: React.FC<Props> = ({
  children,
  icon,
  tone = "accent",
  onClick,
  trailing,
  title,
  ariaLabel,
  className,
}) => {
  const reduceMotion = useReducedMotion();
  const interactive = typeof onClick === "function";

  return (
    <motion.button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      disabled={!interactive}
      whileHover={interactive && !reduceMotion ? { y: -1 } : undefined}
      whileTap={interactive && !reduceMotion ? { scale: 0.98 } : undefined}
      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
      className={`admin-chip admin-chip--${tone} ${interactive ? "is-interactive" : ""} ${className ?? ""}`}
    >
      {icon ? <span className="admin-chip-icon">{icon}</span> : null}
      <span className="admin-chip-label">{children}</span>
      {trailing ? <span className="admin-chip-trailing">{trailing}</span> : null}
    </motion.button>
  );
};
