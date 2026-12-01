import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, m } from "motion/react";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const PRESS_SPRING = { type: "spring", stiffness: 700, damping: 32 } as const;
const RIPPLE_MS = 430;
const RIPPLE_SCALE = 9;
const RANDOMIZE_BY_DEFAULT = false;

type Token =
  | { readonly kind: "digit"; readonly value: string }
  | { readonly kind: "clear" }
  | { readonly kind: "backspace" };

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

interface Ripple {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

interface Props {
  onDigit: (digit: string) => void;
  onClear: () => void;
  onBackspace: () => void;
  disabled: boolean;
  reducedMotion: boolean;
  /** Randomised keypad layout (config flag, off by default). */
  randomize?: boolean;
}

const shuffle = (source: readonly string[]): string[] => {
  const next = [...source];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
};

const labelFor = (token: Token): string => {
  if (token.kind === "digit") return token.value;
  return token.kind === "clear" ? "Clear" : "Delete last digit";
};

/**
 * 3×4 keypad. Minimum 64px keys, spring press feedback and an accent ripple
 * from the touch point. Input is dispatched on click, never gated by an
 * animation, so the digit lands instantly.
 */
export const Keypad: React.FC<Props> = ({
  onDigit,
  onClear,
  onBackspace,
  disabled,
  reducedMotion,
  randomize = RANDOMIZE_BY_DEFAULT,
}) => {
  const [ripples, setRipples] = useState<Record<string, Ripple>>({});
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current = [];
    },
    []
  );

  const tokens = useMemo<Token[]>(() => {
    const ordinals = randomize ? shuffle(DIGITS) : [...DIGITS];
    return [
      ...ordinals.map((value) => ({ kind: "digit" as const, value })),
      { kind: "clear" },
      { kind: "digit", value: "0" },
      { kind: "backspace" },
    ];
  }, [randomize]);

  const dispatch = (token: Token) => {
    if (token.kind === "digit") onDigit(token.value);
    else if (token.kind === "clear") onClear();
    else onBackspace();
  };

  const spawnRipple = (key: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (reducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const id = Date.now() + Math.random();
    setRipples((prev) => ({
      ...prev,
      [key]: { id, x: event.clientX - rect.left, y: event.clientY - rect.top },
    }));
    const timer = window.setTimeout(() => {
      setRipples((prev) => {
        if (prev[key]?.id !== id) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, RIPPLE_MS);
    timers.current.push(timer);
  };

  const keyId = (token: Token, index: number): string =>
    token.kind === "digit" ? `digit-${index}` : `${token.kind}-${index}`;

  return (
    <div className="login-keypad">
      {tokens.map((token, index) => {
        const id = keyId(token, index);
        const utility = token.kind !== "digit";
        const ripple = ripples[id];

        return (
          <m.button
            key={id}
            type="button"
            className={`login-key${utility ? " login-key--utility" : ""}`}
            onClick={() => dispatch(token)}
            onPointerDown={(event) => spawnRipple(id, event)}
            disabled={disabled}
            aria-label={labelFor(token)}
            whileTap={reducedMotion || disabled ? undefined : { scale: 0.96 }}
            transition={PRESS_SPRING}
          >
            {token.kind === "backspace" ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 6H9.5L3 12l6.5 6H21a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1z" />
                <path d="M17 9.5l-5 5" />
                <path d="M12 9.5l5 5" />
              </svg>
            ) : token.kind === "clear" ? (
              "CLR"
            ) : (
              token.value
            )}

            <AnimatePresence>
              {ripple && (
                <m.span
                  className="login-key-ripple"
                  style={{ left: ripple.x, top: ripple.y, marginLeft: -9, marginTop: -9 }}
                  initial={{ scale: 0, opacity: 0.85 }}
                  animate={{ scale: RIPPLE_SCALE, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: RIPPLE_MS / 1000, ease: "easeOut" }}
                />
              )}
            </AnimatePresence>
          </m.button>
        );
      })}
    </div>
  );
};
