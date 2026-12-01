import React from "react";
import { m } from "motion/react";
import type { Variants } from "motion/react";
import { NfcCard } from "./NfcCard";
import { PulseRings } from "./PulseRings";
import { ManualIdInput } from "./ManualIdInput";
import type { LoginMessage, TapState } from "./types";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const CARD_ENTER_SCALE = 0.95;
const STAGGER = 0.075;
const STAGGER_DELAY = 0.1; // rings/card start first, copy follows
const STEP_SPRING = { type: "spring", stiffness: 210, damping: 28, mass: 0.9 } as const;

const containerVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: STAGGER, delayChildren: STAGGER_DELAY } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 240, damping: 28 } },
};

const itemVariantsReduced: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.2 } },
};

interface Props {
  tapState: TapState;
  staffName: string;
  message: LoginMessage;
  rfid: string;
  onRfidChange: (value: string) => void;
  onSubmit: () => void;
  inputRef: React.RefObject<HTMLInputElement>;
  reducedMotion: boolean;
  visible: boolean;
  showSimulate: boolean;
}

const STATUS_TEXT: Record<TapState, string> = {
  idle: "Ready to scan",
  scanning: "Reading card\u2026",
  success: "Card recognized",
  error: "Not recognized",
};

/**
 * Step 1 — the NFC hero. Owns no auth logic: it renders the typed tap state and
 * calls back into LoginPage, which owns the lookup + transitions.
 *
 * forwardRef is required because AnimatePresence's `popLayout` mode measures
 * the exiting step; without a ref React warns and the morph loses its origin.
 */
export const TapStep = React.forwardRef<HTMLDivElement, Props>(function TapStep(
  {
    tapState,
    staffName,
    message,
    rfid,
    onRfidChange,
    onSubmit,
    inputRef,
    reducedMotion,
    visible,
    showSimulate,
  },
  ref
) {
  const busy = tapState === "scanning" || tapState === "success";
  const item = reducedMotion ? itemVariantsReduced : itemVariants;

  return (
    <m.div
      ref={ref}
      className="login-step"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: CARD_ENTER_SCALE }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.16 } }}
      transition={reducedMotion ? { duration: 0.25 } : STEP_SPRING}
    >
      <m.div
        className="login-card login-card--tap"
        variants={containerVariants}
        initial="hidden"
        animate="show"
      >
        <m.div className="relative" variants={item} style={{ marginBottom: "2.25rem" }}>
          <PulseRings state={tapState} reducedMotion={reducedMotion} visible={visible} />
          <NfcCard
            state={tapState}
            reducedMotion={reducedMotion}
            visible={visible}
            layoutId="login-identity-card"
          />
        </m.div>

        <m.div className={`login-status login-status--${tapState}`} variants={item}>
          <span className="login-status-dot" aria-hidden="true" />
          <span>{tapState === "success" && staffName ? `Card recognized \u2014 ${staffName}` : STATUS_TEXT[tapState]}</span>
        </m.div>

        <m.h2 className="login-title" variants={item}>
          Tap Your Card
        </m.h2>

        <m.p className="login-helper" variants={item}>
          Place your card near the reader to sign in, or type your ID below
        </m.p>

        <m.div variants={item} className="text-left">
          <ManualIdInput
            value={rfid}
            onChange={onRfidChange}
            onSubmit={onSubmit}
            inputRef={inputRef}
            disabled={busy}
            reducedMotion={reducedMotion}
          />
        </m.div>

        {showSimulate && (
          <m.div variants={item}>
            <button
              type="button"
              className="login-dev-button"
              onClick={onSubmit}
              disabled={busy || rfid.trim().length === 0}
            >
              Simulate scan
            </button>
          </m.div>
        )}

        <p className="login-message" data-tone={message.tone}>
          {message.text}
        </p>
      </m.div>
    </m.div>
  );
});
