import React, { useEffect, useMemo } from "react";
import { m } from "motion/react";
import type { Variants } from "motion/react";
import type { Staff } from "../../types";
import { StaffCard } from "./StaffCard";
import { PinDots } from "./PinDots";
import { Keypad } from "./Keypad";
import type { LoginMessage, PinState } from "./types";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const STEP_SPRING = { type: "spring", stiffness: 200, damping: 26, mass: 0.9 } as const;
const STAGGER = 0.06;
const SHAKE_DURATION = 0.45;
const LOCK_RING_RADIUS = 15;
const LOCK_RING_CIRCUMFERENCE = 2 * Math.PI * LOCK_RING_RADIUS;
const IDLE_RING_RADIUS = 6;
const IDLE_RING_CIRCUMFERENCE = 2 * Math.PI * IDLE_RING_RADIUS;

const containerVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: STAGGER, delayChildren: 0.06 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 250, damping: 28 } },
};

const itemVariantsReduced: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.2 } },
};

interface Props {
  staff: Staff;
  pin: string;
  pinState: PinState;
  message: LoginMessage;
  lockedSeconds: number;
  lockTotalSeconds: number;
  /** null when the idle auto-return is disabled (default). */
  idleSeconds: number | null;
  idleTotalSeconds: number;
  reducedMotion: boolean;
  randomizeKeypad: boolean;
  onDigit: (digit: string) => void;
  onClear: () => void;
  onBackspace: () => void;
  onSubmit: () => void;
  onBack: () => void;
}

const formatCountdown = (seconds: number): string => {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, "0")}`;
};

/**
 * Step 2 — PIN entry. Fully controlled by LoginPage: this component owns no
 * PIN state, never persists it, and only reports keystrokes upward.
 *
 * forwardRef keeps AnimatePresence's `popLayout` measurement working (see
 * TapStep for the same note).
 */
export const PinStep = React.forwardRef<HTMLDivElement, Props>(function PinStep(
  {
    staff,
    pin,
    pinState,
    message,
    lockedSeconds,
    lockTotalSeconds,
    idleSeconds,
    idleTotalSeconds,
    reducedMotion,
    randomizeKeypad,
    onDigit,
    onClear,
    onBackspace,
    onSubmit,
    onBack,
  },
  ref
) {
  const verifying = pinState === "verifying";
  const success = pinState === "success";
  const locked = pinState === "locked";
  const blocked = verifying || success || locked;
  const looksReady = pin.length === 4;
  const canSignIn = looksReady && !blocked;

  const firstName = useMemo(() => staff.name.split(/\s+/)[0] ?? staff.name, [staff.name]);
  const item = reducedMotion ? itemVariantsReduced : itemVariants;

  /* Hardware keyboard: digits, Backspace, Enter, Escape. */
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (verifying || success) return;
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        onDigit(event.key);
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        onBackspace();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        onSubmit();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onBack();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onDigit, onBackspace, onSubmit, onBack, verifying, success]);

  const statusText = success
    ? `Welcome back, ${firstName}`
    : verifying
      ? "Checking your PIN\u2026"
      : message.text;

  const statusTone = success ? "success" : message.tone;

  return (
    <m.div
      ref={ref}
      className="login-step"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -14, transition: { duration: 0.16 } }}
      transition={reducedMotion ? { duration: 0.25 } : STEP_SPRING}
    >
      <m.div
        className="login-card login-card--pin"
        variants={containerVariants}
        initial="hidden"
        animate="show"
        aria-busy={verifying}
      >
        <m.div className="flex items-center justify-between" variants={item}>
          <button
            type="button"
            className="login-back"
            onClick={onBack}
            disabled={verifying || success}
            aria-label="Back to card scan"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Back
          </button>

          {idleSeconds !== null && idleTotalSeconds > 0 && (
            <span className="login-idle-ring" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r={IDLE_RING_RADIUS} stroke="var(--login-border-strong)" strokeWidth="1.5" />
                <circle
                  cx="7"
                  cy="7"
                  r={IDLE_RING_RADIUS}
                  stroke="var(--login-accent)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeDasharray={IDLE_RING_CIRCUMFERENCE}
                  strokeDashoffset={IDLE_RING_CIRCUMFERENCE * (1 - Math.max(0, idleSeconds) / idleTotalSeconds)}
                  transform="rotate(-90 7 7)"
                />
              </svg>
              {formatCountdown(idleSeconds)}
            </span>
          )}
        </m.div>

        <m.div variants={item}>
          <StaffCard staff={staff} reducedMotion={reducedMotion} layoutId="login-identity-card" />
        </m.div>

        <m.p className="login-label" variants={item}>
          Enter your PIN
        </m.p>

        <m.div variants={item}>
          <m.div
            animate={pinState === "error" && !reducedMotion ? { x: [0, -10, 9, -6, 3, 0] } : { x: 0 }}
            transition={{ duration: SHAKE_DURATION, ease: "easeInOut" }}
          >
            <PinDots filled={pin.length} state={pinState} reducedMotion={reducedMotion} />
          </m.div>
        </m.div>

        <p className="login-message" data-tone={statusTone}>
          {statusText}
        </p>

        <m.div variants={item}>
          <Keypad
            onDigit={onDigit}
            onClear={onClear}
            onBackspace={onBackspace}
            disabled={blocked}
            reducedMotion={reducedMotion}
            randomize={randomizeKeypad}
          />
        </m.div>

        <m.div variants={item}>
          <m.button
            type="button"
            className={`login-signin${looksReady ? " is-ready" : ""}${verifying ? " is-verifying" : ""}${success ? " is-success" : ""}`}
            onClick={onSubmit}
            disabled={!canSignIn}
            whileTap={reducedMotion || !canSignIn ? undefined : { scale: 0.985 }}
            transition={{ type: "spring", stiffness: 600, damping: 30 }}
          >
            {verifying && <span className="login-spinner" aria-hidden="true" />}
            {success && (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12.5l5.5 5.5L20 6.5" />
              </svg>
            )}
            <span>{success ? "Signed in" : verifying ? "Verifying\u2026" : "Sign In"}</span>
          </m.button>
        </m.div>

        {locked && (
          <m.div
            className="login-lock"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
          >
            <span className="login-lock-timer">
              <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
                <circle cx="17" cy="17" r={LOCK_RING_RADIUS} stroke="var(--login-danger-line)" strokeWidth="2" />
                <circle
                  cx="17"
                  cy="17"
                  r={LOCK_RING_RADIUS}
                  stroke="var(--login-danger)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={LOCK_RING_CIRCUMFERENCE}
                  strokeDashoffset={
                    LOCK_RING_CIRCUMFERENCE *
                    (1 - Math.min(1, Math.max(0, lockedSeconds / Math.max(1, lockTotalSeconds))))
                  }
                />
              </svg>
              {lockedSeconds}
            </span>
            <span>Too many attempts. Try again in {formatCountdown(lockedSeconds)}</span>
          </m.div>
        )}
      </m.div>
    </m.div>
  );
});
