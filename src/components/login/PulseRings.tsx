import React from "react";
import { m } from "motion/react";
import type { TapState } from "./types";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const RING_COUNT = 3;
const IDLE_CYCLE = 2.8; // seconds per ring
const SCANNING_CYCLE = 1.05; // rings speed up while reading
const RING_START_SCALE = 0.72;
const RING_END_SCALE = 1.95;
const RING_START_OPACITY = 0.5;

interface Props {
  state: TapState;
  reducedMotion: boolean;
  visible: boolean;
}

/**
 * Concentric "waiting" rings behind the card. Animate transform + opacity only,
 * sit at low opacity, and stop entirely while hidden, reduced-motion, or after
 * the card is recognised.
 */
export const PulseRings: React.FC<Props> = ({ state, reducedMotion, visible }) => {
  const running = visible && !reducedMotion && (state === "idle" || state === "scanning");
  if (!running) return null;

  const cycle = state === "scanning" ? SCANNING_CYCLE : IDLE_CYCLE;

  return (
    <div className="login-rings" aria-hidden="true">
      {Array.from({ length: RING_COUNT }).map((_, index) => (
        <m.span
          key={`${state}-${index}`}
          className="login-ring"
          initial={{ scale: RING_START_SCALE, opacity: 0 }}
          animate={{ scale: [RING_START_SCALE, RING_END_SCALE], opacity: [RING_START_OPACITY, 0] }}
          transition={{
            duration: cycle,
            delay: (index * cycle) / RING_COUNT,
            repeat: Number.POSITIVE_INFINITY,
            ease: "easeOut",
          }}
        />
      ))}
    </div>
  );
};
