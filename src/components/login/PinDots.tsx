import React from "react";
import { AnimatePresence, m } from "motion/react";
import type { PinState } from "./types";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const PIN_LENGTH = 4;
const DOT_SPRING = { type: "spring", stiffness: 520, damping: 26, mass: 0.6 } as const;
const RING_BREATHE = { duration: 2.2, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" } as const;

interface Props {
  filled: number;
  state: PinState;
  reducedMotion: boolean;
}

/**
 * Four PIN boxes. Never renders the digit — only a dot. Filled boxes pop, the
 * next box breathes, errors tint danger, success swaps dots for ticks.
 */
export const PinDots: React.FC<Props> = ({ filled, state, reducedMotion }) => {
  const success = state === "success";

  return (
    <div className="login-pin-row">
      {Array.from({ length: PIN_LENGTH }).map((_, index) => {
        const isFilled = index < filled;
        const isActive = index === filled && (state === "empty" || state === "typing");
        const classes = [
          "login-pindot",
          isFilled ? "is-filled" : "",
          isActive ? "is-active" : "",
          state === "error" ? "is-error" : "",
          success ? "is-success" : "",
          state === "locked" ? "is-locked" : "",
        ]
          .filter(Boolean)
          .join(" ");

        return (
          <div key={index} className={classes} aria-hidden="true">
            <AnimatePresence initial={false} mode="popLayout">
              {success ? (
                <m.svg
                  key="check"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1, transition: DOT_SPRING }}
                  exit={{ scale: 0.4, opacity: 0 }}
                >
                  <path d="M4 12.5l5.5 5.5L20 6.5" />
                </m.svg>
              ) : isFilled ? (
                <m.span
                  key="dot"
                  className="login-pin-fill"
                  initial={{ scale: reducedMotion ? 1 : 0.2, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.2, opacity: 0 }}
                  transition={reducedMotion ? { duration: 0.12 } : DOT_SPRING}
                />
              ) : null}
            </AnimatePresence>

            {isActive && !reducedMotion && (
              <m.span
                className="login-pindot-ring"
                initial={{ opacity: 0.2, scale: 0.99 }}
                animate={{ opacity: [0.2, 0.8, 0.2], scale: [0.99, 1.035, 0.99] }}
                transition={RING_BREATHE}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
