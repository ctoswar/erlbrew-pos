import React from "react";
import { AnimatePresence, m } from "motion/react";
import { formatTime } from "../../utils";
import type { MotionProps } from "motion/react";

/** Tweakables */
const ROLL_DURATION = 0.34; // seconds per changed glyph
const ROLL_EASE = [0.16, 1, 0.3, 1] as const;
const ROLL_OFFSET = "0.85em";

interface Props {
  time: Date;
  reducedMotion: boolean;
}

const glyph = (ch: string): string => (ch === " " ? "\u00A0" : ch);

/**
 * Clock whose glyphs roll vertically when they change instead of snapping.
 * Only the characters that actually changed re-mount, so a per-second tick
 * costs at most one or two animated spans.
 */
export const ClockDisplay: React.FC<Props> = ({ time, reducedMotion }) => {
  const label = formatTime(time);
  const chars = Array.from(label);

  const charMotion: MotionProps = reducedMotion
    ? { initial: { opacity: 0.4 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { y: ROLL_OFFSET, opacity: 0 },
        animate: { y: "0em", opacity: 1 },
        exit: { y: `-${ROLL_OFFSET}`, opacity: 0 },
        transition: { duration: ROLL_DURATION, ease: ROLL_EASE },
      };

  return (
    <div className="login-clock" role="timer" aria-label={`Current time ${label}`}>
      {chars.map((ch, index) => (
        <span className="login-clock-char" key={`slot-${index}`} aria-hidden="true">
          <AnimatePresence initial={false} mode="popLayout">
            <m.span
              key={`${ch}-${index}`}
              {...charMotion}
              style={{ display: "inline-block" }}
            >
              {glyph(ch)}
            </m.span>
          </AnimatePresence>
        </span>
      ))}
    </div>
  );
};
