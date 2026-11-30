import React from "react";
import { motion, useReducedMotion } from "motion/react";

interface Props {
  /** Decorative illustration / icon. */
  icon?: React.ReactNode;
  title: string;
  description?: string;
  /** Optional call to action. */
  action?: React.ReactNode;
  /** "compact" for inline card states, "block" for a full panel. */
  size?: "compact" | "block";
  className?: string;
}

/**
 * Real empty state — used instead of rendering zero-valued charts or
 * placeholder rows that imply data exists.
 */
export const EmptyState: React.FC<Props> = ({
  icon,
  title,
  description,
  action,
  size = "compact",
  className,
}) => {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className={`admin-empty admin-empty--${size} ${className ?? ""}`}
      role="status"
    >
      {icon ? (
        <span className="admin-empty-icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <p className="admin-empty-title">{title}</p>
      {description ? <p className="admin-empty-desc">{description}</p> : null}
      {action ? <div className="admin-empty-action">{action}</div> : null}
    </motion.div>
  );
};
