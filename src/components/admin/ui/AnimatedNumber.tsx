import React, { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion, type AnimationPlaybackControls } from "motion/react";

interface Props {
  /** Current numeric value. */
  value: number;
  /** Formats the animated intermediate value. Defaults to a plain number. */
  format?: (n: number) => string;
  /**
   * Change this to replay the count-up. Used so that a background sync
   * (which silently changes `value`) never animates, while an explicit
   * period switch does.
   */
  animateKey?: string | number;
  /** Tween duration in seconds. */
  duration?: number;
  className?: string;
  /** Rendered before the number (e.g. a currency symbol). */
  prefix?: string;
}

/**
 * Spring-ish count-up for KPI readouts.
 *
 * - Mounts by counting up from 0.
 * - Replays whenever `animateKey` changes (period switch, filter change).
 * - Plain `value` changes (background sync / refresh) snap instantly so we
 *   never flash an animation while data refreshes underneath the operator.
 *
 * The animation is intentionally *not* cancelled in the effect cleanup:
 * React StrictMode mounts, unmounts and remounts effects in development, and
 * cancelling there would freeze the counter at 0. Instead the running
 * animation is replaced only when the period key actually changes.
 */
export const AnimatedNumber: React.FC<Props> = ({
  value,
  format = (n) => n.toLocaleString("en-PH"),
  animateKey,
  duration = 0.4,
  className,
  prefix,
}) => {
  const reduceMotion = useReducedMotion();
  const [display, setDisplay] = useState(reduceMotion ? value : 0);

  const currentRef = useRef(reduceMotion ? value : 0);
  const targetRef = useRef(value);
  const controlsRef = useRef<AnimationPlaybackControls | null>(null);
  /** Key the current count-up belongs to. `null` = nothing animated yet. */
  const animatedKeyRef = useRef<string | number | undefined | null>(null);

  useEffect(() => {
    targetRef.current = value;

    if (reduceMotion) {
      controlsRef.current?.stop();
      controlsRef.current = null;
      currentRef.current = value;
      setDisplay(value);
      animatedKeyRef.current = animateKey;
      return;
    }

    const keyChanged = animatedKeyRef.current === null || animatedKeyRef.current !== animateKey;
    const running = controlsRef.current?.state === "running";

    if (keyChanged) {
      // Explicit interaction (period switch, filter change) → play the tween.
      controlsRef.current?.stop();
      const from = currentRef.current;
      const controls = animate(from, value, {
        duration,
        ease: [0.16, 1, 0.3, 1],
        onUpdate: (latest) => {
          currentRef.current = latest;
          setDisplay(latest);
        },
        onComplete: () => {
          controlsRef.current = null;
          // A background sync may have landed mid-flight — settle on the latest value.
          const final = targetRef.current;
          currentRef.current = final;
          setDisplay(final);
        },
      });
      controlsRef.current = controls;
      animatedKeyRef.current = animateKey;
      return;
    }

    if (!running) {
      // Background sync / refresh → snap, never animate.
      currentRef.current = value;
      setDisplay(value);
    }
  }, [animateKey, value, reduceMotion, duration]);

  return (
    <span className={`admin-metric-value ${className ?? ""}`}>
      {prefix}
      {format(display)}
    </span>
  );
};
