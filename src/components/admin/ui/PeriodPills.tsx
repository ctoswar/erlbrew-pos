import { motion, useReducedMotion } from "motion/react";

export interface PeriodOption<T extends string = string> {
  label: string;
  value: T;
}

interface Props<T extends string = string> {
  options: readonly PeriodOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Shared layout id — the indicator slides between pills. */
  layoutId?: string;
  /** Accessible group label. */
  label?: string;
  className?: string;
  size?: "sm" | "md";
}

/**
 * Period selector with a shared-layout indicator.
 *
 * The active pill background is a single `layoutId` element, so the
 * highlight slides from one period to the next instead of blinking.
 */
export function PeriodPills<T extends string = string>({
  options,
  value,
  onChange,
  layoutId = "admin-period-pill",
  label = "Period",
  className,
  size = "sm",
}: Props<T>) {
  const reduceMotion = useReducedMotion();

  return (
    <div className={`admin-pills ${size === "sm" ? "admin-pills--sm" : "admin-pills--md"} ${className ?? ""}`} role="group" aria-label={label}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`admin-pill ${active ? "is-active" : ""}`}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                className="admin-pill-indicator"
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 520, damping: 38, mass: 0.7 }
                }
              />
            ) : null}
            <span className="admin-pill-label">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
