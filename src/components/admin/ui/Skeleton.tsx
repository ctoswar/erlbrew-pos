import React from "react";

interface Props {
  className?: string;
  /** Rounded corners radius. */
  radius?: string;
}

/**
 * Shimmering placeholder. Used instead of "₱0.00" style placeholders while
 * a panel is loading.
 */
export const Skeleton: React.FC<Props> = ({ className = "", radius = "0.5rem" }) => (
  <span className={`admin-skeleton ${className}`} style={{ borderRadius: radius }} aria-hidden="true" />
);

/** A stack of skeleton lines, useful for table / list placeholders. */
export const SkeletonRows: React.FC<{ rows?: number; className?: string }> = ({
  rows = 4,
  className = "",
}) => (
  <div className={`admin-skeleton-stack ${className}`} aria-hidden="true">
    {Array.from({ length: rows }).map((_, i) => (
      <Skeleton key={i} className="admin-skeleton-row" />
    ))}
  </div>
);
