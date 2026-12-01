import React from "react";
import { m } from "motion/react";

/** Tweakables — keep the element count small (3 blobs + 6 wisps). */
const DRIFT_DURATIONS = [38, 46, 54];
const DRIFT_DISTANCE = 26;
const WISPS = [
  { left: "10%", delay: 0, duration: 15, height: "22vh" },
  { left: "24%", delay: 4.5, duration: 18, height: "16vh" },
  { left: "41%", delay: 2, duration: 21, height: "26vh" },
  { left: "58%", delay: 7, duration: 17, height: "18vh" },
  { left: "76%", delay: 1.5, duration: 23, height: "24vh" },
  { left: "89%", delay: 9, duration: 19, height: "15vh" },
] as const;

interface Props {
  /** False while the document is hidden — freezes every loop. */
  active: boolean;
  reducedMotion: boolean;
}

/**
 * Pure-CSS/SVG-free ambient wash: three blurred radial blobs drifting on
 * transform alone (blur radius is static, never animated) plus a handful of
 * steam wisps. Cream/latte in light, deep roast + amber in dark.
 */
export const AmbientBackground: React.FC<Props> = ({ active, reducedMotion }) => {
  const drifting = active && !reducedMotion;

  const blobMotion = (index: number) => ({
    animate: drifting
      ? {
          x: [0, DRIFT_DISTANCE, -DRIFT_DISTANCE * 0.6, 0],
          y: [0, -DRIFT_DISTANCE * 0.75, DRIFT_DISTANCE * 0.6, 0],
          scale: [1, 1.05, 0.98, 1],
        }
      : { x: 0, y: 0, scale: 1 },
    transition: {
      duration: DRIFT_DURATIONS[index] ?? 42,
      repeat: drifting ? Number.POSITIVE_INFINITY : 0,
      ease: "easeInOut" as const,
    },
  });

  return (
    <div
      className={`login-ambient${active ? "" : " login-anim-paused"}`}
      aria-hidden="true"
    >
      <m.div className="login-blob login-blob--a" {...blobMotion(0)} />
      <m.div className="login-blob login-blob--b" {...blobMotion(1)} />
      <m.div className="login-blob login-blob--c" {...blobMotion(2)} />

      {!reducedMotion &&
        WISPS.map((wisp, index) => (
          <span
            key={`wisp-${index}`}
            className="login-wisp"
            style={{
              left: wisp.left,
              height: wisp.height,
              animationDelay: `${wisp.delay}s`,
              animationDuration: `${wisp.duration}s`,
            }}
          />
        ))}
    </div>
  );
};
