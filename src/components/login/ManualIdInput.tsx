import React, { useState } from "react";
import { m } from "motion/react";

/* ── Tweakables ──────────────────────────────────────────────────────────── */
const FOCUS_RING_SPRING = { type: "spring", stiffness: 320, damping: 26 } as const;

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  inputRef: React.RefObject<HTMLInputElement>;
  disabled: boolean;
  reducedMotion: boolean;
}

/**
 * Touch-friendly manual ID entry. This is also the capture target for a USB /
 * HID card reader (the reader types the UID then presses Enter), so the hidden
 * scanner input from the old screen is no longer needed.
 */
export const ManualIdInput: React.FC<Props> = ({
  value,
  onChange,
  onSubmit,
  inputRef,
  disabled,
  reducedMotion,
}) => {
  const [focused, setFocused] = useState(false);
  const canSubmit = value.trim().length > 0 && !disabled;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (canSubmit) onSubmit();
    }
  };

  return (
    <div className="login-id-field">
      <m.div
        className="login-focus-ring"
        initial={false}
        animate={{
          opacity: focused ? 1 : 0,
          scale: focused ? 1 : 0.985,
        }}
        transition={reducedMotion ? { duration: 0.12 } : FOCUS_RING_SPRING}
      />

      <span className="login-id-icon" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2.5" y="5" width="19" height="14" rx="3" />
          <path d="M2.5 10h19" />
          <path d="M6.5 14.5h3" />
        </svg>
      </span>

      <input
        ref={inputRef}
        className="login-id-input"
        value={value}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
        onKeyDown={handleKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Enter staff ID or tap card"
        aria-label="Staff ID or card ID"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        enterKeyHint="go"
        inputMode="text"
        disabled={disabled}
      />

      <button
        type="button"
        className="login-id-submit"
        onClick={onSubmit}
        disabled={!canSubmit}
        aria-label="Continue with this ID"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h13" />
          <path d="M12 5l7 7-7 7" />
        </svg>
      </button>
    </div>
  );
};
