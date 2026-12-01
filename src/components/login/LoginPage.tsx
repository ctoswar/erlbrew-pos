import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LazyMotion, domMax } from "motion/react";
import type { Role, Staff } from "../../types";
import { useClock } from "../../hooks/useClock";
import { useFullscreen } from "../../hooks/useFullscreen";
import { useReducedMotion } from "motion/react";
import { apiGet, apiPost, setAuthToken } from "../../utils/api";
import { unlockAudio } from "../../utils/sound";
import { useLocation } from "../../contexts/LocationContext";
import { AmbientBackground } from "./AmbientBackground";
import { BrandSidebar, CoffeeMark } from "./BrandSidebar";
import { BranchSetup } from "./BranchSetup";
import { TapStep } from "./TapStep";
import { PinStep } from "./PinStep";
import { EMPTY_MESSAGE } from "./types";
import type { LoginMessage, LoginStep, PinState, TapState } from "./types";
import { useDocumentVisible } from "./useDocumentVisible";

/* ── Tweakables ──────────────────────────────────────────────────────────── */

/** How long the recognised card stays on screen before the PIN step. */
const TAP_SUCCESS_HOLD_MS = 1300;
/** How long a failed card lookup stays in the error state. */
const TAP_ERROR_RESET_MS = 2500;
/** How long the wrong-PIN shake stays up before the dots clear. */
const PIN_ERROR_HOLD_MS = 750;
/** How long "Welcome back" stays before handing over to the dashboard. */
const LOGIN_SUCCESS_HOLD_MS = 900;
/**
 * Server rate-limit (express-rate-limit: 10 attempts / 15 min per IP) is the
 * only lockout this app has. There is no per-staff attempt counter in the API,
 * so the countdown is UI feedback for a 429 — not a new security rule.
 */
const LOCKOUT_SECONDS = 60;
/**
 * Auto-return from PIN to the card step after inactivity. DISABLED by default
 * because the app has no existing login timeout; set to e.g. 30000 to enable.
 */
const PIN_IDLE_TIMEOUT_MS = 0;
/** Randomised keypad layout. Config flag, off by default. */
const RANDOMIZE_KEYPAD = false;

interface CompanyInfo {
  company_name: string;
  company_address: string;
  company_phone: string;
  company_email: string;
  company_logo: string;
}

interface RfidStaffResponse {
  id: number;
  name: string;
  role: Role;
  initials: string;
  color: string;
  location_id?: number | null;
}

interface Props {
  onLogin: (staff: Staff) => void;
}

const RATE_LIMITED = /failed: 429\b/;

/**
 * LoginPage — orchestration only. It owns the two typed state machines
 * (TapState, PinState) plus every network call; the steps below it are pure
 * props. This mirrors the original LoginScreen behaviour 1:1:
 *   GET  /staff/rfid/:rfid   → recognised card
 *   POST /staff/login        → { token, clockAction? }
 */
export const LoginPage: React.FC<Props> = ({ onLogin }) => {
  const { locations, loading: locationsLoading, isDeviceConfigured, configureDeviceLocation } = useLocation();
  const time = useClock();
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen();
  const prefersReducedMotion = useReducedMotion();
  const reducedMotion = prefersReducedMotion === true;
  const documentVisible = useDocumentVisible();

  const [company] = useState<CompanyInfo>(() => {
    try {
      const stored = localStorage.getItem("erlbrew_company_settings");
      return stored
        ? JSON.parse(stored)
        : { company_name: "Erlbrew", company_address: "", company_phone: "", company_email: "", company_logo: "" };
    } catch {
      return { company_name: "Erlbrew", company_address: "", company_phone: "", company_email: "", company_logo: "" };
    }
  });

  /* ── State machines ──────────────────────────────────────────────────── */
  const [step, setStep] = useState<LoginStep>("tap");
  const [tapState, setTapState] = useState<TapState>("idle");
  const [pinState, setPinState] = useState<PinState>("empty");

  const [rfid, setRfid] = useState("");
  const [pin, setPin] = useState("");
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [message, setMessage] = useState<LoginMessage>(EMPTY_MESSAGE);

  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [lockedTotal, setLockedTotal] = useState(LOCKOUT_SECONDS);
  const [now, setNow] = useState<number>(() => Date.now());
  const [activityAt, setActivityAt] = useState<number>(() => Date.now());
  const [idleNow, setIdleNow] = useState<number>(() => Date.now());

  const rfidInputRef = useRef<HTMLInputElement>(null);
  const scanningRef = useRef(false);
  const successTimer = useRef<number | null>(null);
  const errorTimer = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (successTimer.current !== null) {
      window.clearTimeout(successTimer.current);
      successTimer.current = null;
    }
    if (errorTimer.current !== null) {
      window.clearTimeout(errorTimer.current);
      errorTimer.current = null;
    }
  }, []);

  /* Never leave a timer running after unmount (and drop the PIN with the tree). */
  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (step === "tap") rfidInputRef.current?.focus();
  }, [step]);

  /* ── Card recognition ────────────────────────────────────────────────── */
  const handleRfidSubmit = useCallback(async (raw: string) => {
    const trimmed = raw.replace(/[\x00-\x1f]/g, "").trim().toUpperCase();
    if (!trimmed || scanningRef.current) return;

    scanningRef.current = true;
    setTapState("scanning");
    setMessage(EMPTY_MESSAGE);

    try {
      const found = await apiGet<RfidStaffResponse | null>(`/staff/rfid/${encodeURIComponent(trimmed)}`);
      if (!found || !found.id) {
        setTapState("error");
        setMessage({ text: "Card not registered. See admin.", tone: "error" });
        setRfid("");
        return;
      }
      const staff: Staff = { ...found, rfid: trimmed, pin: "", locationId: found.location_id ?? null };
      setSelectedStaff(staff);
      setRfid(trimmed);
      setTapState("success");
      setMessage(EMPTY_MESSAGE);
    } catch (error: unknown) {
      const rateLimited = error instanceof Error && RATE_LIMITED.test(error.message);
      setTapState("error");
      setMessage({
        text: rateLimited
          ? "Too many card taps. Please wait a moment."
          : "Card not recognized. Try again or enter your ID",
        tone: "error",
      });
      setRfid("");
    } finally {
      scanningRef.current = false;
    }
  }, []);

  /* Card recognised → morph into the PIN step. The NFC listener is untouched:
     the guard above only prevents a double submit from the same tap. */
  useEffect(() => {
    if (tapState !== "success") return;
    const timer = window.setTimeout(() => {
      setStep("pin");
      setPinState("empty");
      setMessage(EMPTY_MESSAGE);
    }, TAP_SUCCESS_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [tapState]);

  useEffect(() => {
    if (tapState !== "error") return;
    const timer = window.setTimeout(() => {
      setTapState("idle");
      setMessage(EMPTY_MESSAGE);
    }, TAP_ERROR_RESET_MS);
    return () => window.clearTimeout(timer);
  }, [tapState]);

  /* ── PIN entry ───────────────────────────────────────────────────────── */
  const blocked = pinState === "verifying" || pinState === "success" || pinState === "locked";

  const handleDigit = useCallback(
    (digit: string) => {
      if (blocked) return;
      if (pinState !== "error" && pin.length >= 4) return;
      clearTimers();
      const next = pinState === "error" ? digit : `${pin}${digit}`;
      setPin(next);
      setPinState(next.length === 4 ? "complete" : "typing");
      setMessage(EMPTY_MESSAGE);
    },
    [blocked, pin, pinState, clearTimers]
  );

  const handleBackspace = useCallback(() => {
    if (blocked) return;
    clearTimers();
    const next = pin.slice(0, -1);
    setPin(next);
    setPinState(next.length === 0 ? "empty" : "typing");
    setMessage(EMPTY_MESSAGE);
  }, [blocked, pin, clearTimers]);

  const handleClear = useCallback(() => {
    if (blocked) return;
    clearTimers();
    setPin("");
    setPinState("empty");
    setMessage(EMPTY_MESSAGE);
  }, [blocked, clearTimers]);

  const handleSubmit = useCallback(() => {
    if (!selectedStaff) return;
    if (pin.length !== 4) return;
    if (pinState === "verifying" || pinState === "success" || pinState === "locked") return;

    unlockAudio();

    setPinState("verifying");
    setMessage(EMPTY_MESSAGE);

    apiPost<{ token: string; clockAction?: string }>("/staff/login", {
      rfid: selectedStaff.rfid,
      pin,
    })
      .then((data) => {
        if (!data?.token) throw new Error("No token");
        setAuthToken(data.token);
        const clockMsg = data.clockAction === "clock_in" ? " \u2713 Clocked in!" : "";
        setPinState("success");
        setMessage({ text: `Welcome, ${selectedStaff.name}${clockMsg}`, tone: "success" });
        successTimer.current = window.setTimeout(() => {
          setPin("");
          onLogin(selectedStaff);
        }, LOGIN_SUCCESS_HOLD_MS);
      })
      .catch((error: unknown) => {
        if (error instanceof Error && RATE_LIMITED.test(error.message)) {
          setPin("");
          setPinState("locked");
          setLockedTotal(LOCKOUT_SECONDS);
          setLockedUntil(Date.now() + LOCKOUT_SECONDS * 1000);
          setMessage(EMPTY_MESSAGE);
          return;
        }
        setPinState("error");
        setMessage({
          text:
            error instanceof Error && error.message.includes("not assigned")
              ? "This staff account is not assigned to a branch. Ask a manager."
              : "Incorrect PIN. Try again.",
          tone: "error",
        });
        errorTimer.current = window.setTimeout(() => {
          setPin("");
          setPinState("empty");
        }, PIN_ERROR_HOLD_MS);
      });
  }, [selectedStaff, pin, pinState, onLogin]);

  const goBack = useCallback(() => {
    clearTimers();
    setStep("tap");
    setSelectedStaff(null);
    setPin("");
    setPinState("empty");
    setTapState("idle");
    setLockedUntil(null);
    setMessage(EMPTY_MESSAGE);
  }, [clearTimers]);

  /* ── Lockout countdown (429 only) ────────────────────────────────────── */
  useEffect(() => {
    if (lockedUntil === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [lockedUntil]);

  useEffect(() => {
    if (lockedUntil === null || now < lockedUntil) return;
    setLockedUntil(null);
    setPinState("empty");
    setMessage(EMPTY_MESSAGE);
  }, [lockedUntil, now]);

  const lockedSeconds = lockedUntil === null ? 0 : Math.max(0, Math.ceil((lockedUntil - now) / 1000));

  /* ── Optional inactivity return (config flag) ────────────────────────── */
  useEffect(() => {
    setActivityAt(Date.now());
  }, [pin, step]);

  useEffect(() => {
    if (PIN_IDLE_TIMEOUT_MS <= 0 || step !== "pin") return;
    const interval = window.setInterval(() => setIdleNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [step]);

  const idleSeconds = useMemo(() => {
    if (PIN_IDLE_TIMEOUT_MS <= 0 || step !== "pin") return null;
    return Math.max(0, Math.ceil((activityAt + PIN_IDLE_TIMEOUT_MS - idleNow) / 1000));
  }, [step, activityAt, idleNow]);

  useEffect(() => {
    if (PIN_IDLE_TIMEOUT_MS <= 0 || step !== "pin") return;
    if (pinState === "verifying" || pinState === "success") return;
    const remaining = Math.max(0, activityAt + PIN_IDLE_TIMEOUT_MS - Date.now());
    const timer = window.setTimeout(goBack, remaining);
    return () => window.clearTimeout(timer);
  }, [step, pinState, activityAt, goBack]);

  /* ── Live region copy (never announces PIN digits) ───────────────────── */
  const announcement = useMemo(() => {
    if (step === "tap") {
      if (tapState === "scanning") return "Reading card";
      if (tapState === "success" && selectedStaff) {
        return `Card recognized. ${selectedStaff.name}. Enter your PIN.`;
      }
      if (tapState === "error") return message.text;
      return "Ready to scan. Tap your card or enter your staff ID.";
    }
    if (pinState === "verifying") return "Verifying PIN";
    if (pinState === "success" && selectedStaff) return `Welcome back, ${selectedStaff.name}`;
    if (pinState === "locked") return `Too many attempts. Try again in ${lockedSeconds} seconds`;
    if (pinState === "error") return message.text;
    if (pin.length === 4) return "Four digits entered. Press Sign In.";
    return `${pin.length} of 4 digits entered`;
  }, [step, tapState, pinState, pin.length, selectedStaff, message.text, lockedSeconds]);

  return (
    <LazyMotion features={domMax} strict>
      {!isDeviceConfigured ? (
        <BranchSetup locations={locations} loading={locationsLoading} onConfigure={configureDeviceLocation} />
      ) : (
        <div className="login-root">
          <AmbientBackground active={documentVisible} reducedMotion={reducedMotion} />
          <BrandSidebar
            companyName={company.company_name}
            companyLogo={company.company_logo}
            companyAddress={company.company_address}
            time={time}
            reducedMotion={reducedMotion}
          />

          <main className={`login-main${step === "pin" ? " login-main--pin" : ""}`}>
            <div className="login-mobile-brand">
              {company.company_logo ? (
                <img src={company.company_logo} alt="" className="login-brand-logo" style={{ width: 40, height: 40 }} />
              ) : (
                <div className="login-brand-tile" style={{ width: 44, height: 44, marginBottom: "0.6rem" }}>
                  <CoffeeMark />
                </div>
              )}
              <h1 className="login-brand-name" style={{ fontSize: "1.05rem" }}>
                {company.company_name || "Erlbrew"}
              </h1>
              <p className="login-kicker" style={{ fontSize: 8 }}>
                Point of Sale
              </p>
            </div>

            <div className="login-stage">
              <AnimatePresence mode="popLayout" initial={false}>
                {step === "tap" ? (
                  <TapStep
                    key="tap"
                    tapState={tapState}
                    staffName={selectedStaff?.name ?? ""}
                    message={message}
                    rfid={rfid}
                    onRfidChange={setRfid}
                    onSubmit={() => handleRfidSubmit(rfid)}
                    inputRef={rfidInputRef}
                    reducedMotion={reducedMotion}
                    visible={documentVisible}
                    showSimulate={import.meta.env.DEV}
                  />
                ) : selectedStaff ? (
                  <PinStep
                    key="pin"
                    staff={selectedStaff}
                    pin={pin}
                    pinState={pinState}
                    message={message}
                    lockedSeconds={lockedSeconds}
                    lockTotalSeconds={lockedTotal}
                    idleSeconds={idleSeconds}
                    idleTotalSeconds={PIN_IDLE_TIMEOUT_MS / 1000}
                    reducedMotion={reducedMotion}
                    randomizeKeypad={RANDOMIZE_KEYPAD}
                    onDigit={handleDigit}
                    onClear={handleClear}
                    onBackspace={handleBackspace}
                    onSubmit={handleSubmit}
                    onBack={goBack}
                  />
                ) : null}
              </AnimatePresence>
            </div>
          </main>

          <button
            type="button"
            className="login-fullscreen"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {isFullscreen ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 3H3v6" />
                <path d="M15 3h6v6" />
                <path d="M15 21h6v-6" />
                <path d="M9 21H3v-6" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 9V3h6" />
                <path d="M21 9V3h-6" />
                <path d="M21 15v6h-6" />
                <path d="M3 15v6h6" />
              </svg>
            )}
          </button>

          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {announcement}
          </div>
        </div>
      )}
    </LazyMotion>
  );
};
