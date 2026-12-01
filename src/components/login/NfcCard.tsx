import React from "react";
import { m, useMotionValue, useSpring, useTransform } from "motion/react";
import type { TapState } from "./types";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const MAX_TILT_DEG = 12; // pointer tilt clamp
const TILT_SPRING = { stiffness: 150, damping: 18, mass: 0.7 } as const;
const FLOAT_DURATION = 6.4; // seconds for one float cycle
const FLOAT_HEIGHT = 7; // px
const SCAN_NUDGE = -10; // px toward the reader while scanning
const GLARE_RANGE = "16%"; // specular travel, opposite the pointer
const SHIMMER_ENABLED = true;

const clamp = (n: number): number => Math.max(-0.5, Math.min(0.5, n));

interface Props {
  state: TapState;
  reducedMotion: boolean;
  /** False while document.hidden — idle loops settle to rest. */
  visible: boolean;
  /** Shared-element id used to morph this card into the staff card. */
  layoutId?: string;
}

/**
 * The NFC card: a pure-DOM 3D object. Metal is faked with layered gradients,
 * an inset highlight, a masked gradient rim and a glare that travels opposite
 * the pointer. Tilt runs entirely on motion values — no React re-render on
 * pointer move.
 */
export const NfcCard: React.FC<Props> = ({ state, reducedMotion, visible, layoutId }) => {
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springX = useSpring(pointerX, TILT_SPRING);
  const springY = useSpring(pointerY, TILT_SPRING);

  const rotateY = useTransform(springX, [-0.5, 0.5], [-MAX_TILT_DEG, MAX_TILT_DEG]);
  const rotateX = useTransform(springY, [-0.5, 0.5], [MAX_TILT_DEG, -MAX_TILT_DEG]);
  const glareX = useTransform(springX, [-0.5, 0.5], [GLARE_RANGE, `-${GLARE_RANGE}`]);
  const glareY = useTransform(springY, [-0.5, 0.5], [GLARE_RANGE, `-${GLARE_RANGE}`]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    pointerX.set(clamp((event.clientX - rect.left) / rect.width - 0.5));
    pointerY.set(clamp((event.clientY - rect.top) / rect.height - 0.5));
  };

  const resetTilt = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const settled = state === "success";
  const idleFloat = !reducedMotion && visible && state === "idle";

  const floatAnimate =
    state === "error"
      ? { x: [0, -9, 8, -6, 4, 0], y: 0 }
      : state === "scanning"
        ? { x: 0, y: SCAN_NUDGE }
        : settled || !idleFloat
          ? { x: 0, y: 0 }
          : { x: 0, y: [0, -FLOAT_HEIGHT, 0] };

  const floatTransition =
    state === "error"
      ? { duration: 0.5, ease: "easeInOut" as const }
      : state === "scanning"
        ? { type: "spring" as const, stiffness: 220, damping: 22 }
        : settled
          ? { type: "spring" as const, stiffness: 200, damping: 26 }
          : idleFloat
            ? { duration: FLOAT_DURATION, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" as const }
            : { type: "spring" as const, stiffness: 160, damping: 24 };

  const shadowAnimate = idleFloat
    ? { opacity: [0.55, 0.3, 0.55], scaleX: [1, 0.9, 1] }
    : { opacity: settled ? 0.28 : 0.45, scaleX: settled ? 0.92 : 1 };

  return (
    <m.div
      className="login-nfc-scene"
      aria-hidden="true"
      layoutId={settled ? layoutId : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
      style={{ touchAction: "pan-y" }}
    >
      <m.div
        className="login-nfc-float"
        animate={floatAnimate}
        transition={floatTransition}
      >
        <m.div
          className="login-nfc-tilt"
          style={{ rotateX, rotateY }}
        >
          <div className="login-nfc-face">
            <m.div
              className="login-nfc-glare"
              style={{ x: glareX, y: glareY }}
            />
          </div>

          <div className="login-nfc-rim" />

          {SHIMMER_ENABLED && <div className="login-nfc-shimmer" />}

          <div className="login-nfc-content">
            <div className="login-nfc-chip" />
            <svg
              className="login-nfc-contactless"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="M4 12a8 8 0 0 1 8-8" />
              <path d="M7.5 12a4.5 4.5 0 0 1 4.5-4.5" />
              <path d="M11 12a1 1 0 0 1 1-1" />
            </svg>

            <div className="login-nfc-marks">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>

            <span className="login-nfc-holder">STAFF ACCESS</span>
            <span className="login-nfc-wordmark">ERLBREW</span>
          </div>
        </m.div>
      </m.div>

      <m.div
        className="login-nfc-shadow"
        animate={shadowAnimate}
        transition={
          idleFloat
            ? { duration: FLOAT_DURATION, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }
            : { duration: 0.4, ease: "easeOut" }
        }
      />

      {state === "scanning" && (
        <svg className="login-nfc-arc" viewBox="0 0 236 160" fill="none">
          <rect
            x="1"
            y="1"
            width="234"
            height="158"
            rx="22"
            stroke="var(--login-border-strong)"
            strokeWidth="1"
            strokeDasharray="3 7"
            opacity="0.5"
          />
          <m.rect
            x="1"
            y="1"
            width="234"
            height="158"
            rx="22"
            stroke="var(--login-accent)"
            strokeWidth="1.6"
            strokeLinecap="round"
            initial={{ pathLength: 0.05, opacity: 0.9 }}
            animate={{ pathLength: 1, opacity: 0.55 }}
            transition={{ duration: 1.5, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
          />
        </svg>
      )}

      {state === "error" && <m.div className="login-nfc-tint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} />}

      {settled && (
        <m.div
          className="login-nfc-check"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18 }}
        >
          <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
            <m.circle
              cx="28"
              cy="28"
              r="24"
              stroke="var(--login-success)"
              strokeWidth="1.5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.42, ease: "easeOut" }}
            />
            <m.path
              d="M17 29l7.5 7.5L39 21"
              stroke="var(--login-success)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.34, delay: 0.3, ease: "easeOut" }}
            />
          </svg>
        </m.div>
      )}
    </m.div>
  );
};
