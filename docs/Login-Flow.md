# Login Flow

Two-step staff sign-in: **tap the card** → **enter the PIN**. Rebuilt for v2.0 as a
motion-driven experience in both themes, with no change to the auth contract.

```
src/components/LoginScreen.tsx        thin adapter kept for App.tsx
src/components/login/
├── LoginPage.tsx        orchestrator: state machines + network calls
├── TapStep.tsx          step 1 shell (title, helper, ID input, dev scan)
├── NfcCard.tsx          pure-DOM 3D card, pointer tilt, glare, shimmer
├── PulseRings.tsx       concentric "waiting" rings
├── ManualIdInput.tsx    touch/keyboard/HID card reader input
├── StaffCard.tsx        recognised identity card (shared-layout target)
├── PinStep.tsx          step 2 shell (back, dots, keypad, sign in, lockout)
├── PinDots.tsx          four boxes, dots only — never the digits
├── Keypad.tsx           3×4 keys, press spring, ripple
├── ClockDisplay.tsx     rolling digits
├── BrandSidebar.tsx     logo + steam, wordmark, clock, address, version
├── AmbientBackground.tsx  drifting blobs + steam wisps
├── BranchSetup.tsx      pre-login branch gate (unchanged behaviour)
├── types.ts             LoginStep / TapState / PinState / LoginMessage
└── useDocumentVisible.ts  pauses continuous animation while the tab is hidden

src/styles/login-tokens.css   light + dark token values (the only colour source)
src/styles/login.css          .login-* component layer, consumes the tokens
```

## State machines

Two typed unions live in `LoginPage`. The steps are pure props and never mutate
state themselves.

```
LoginStep : 'tap' | 'pin'

TapState  : idle → scanning → success → (pin)
                       ↘ error ──(2.5 s)──→ idle

PinState  : empty → typing → complete → verifying → success
                                     ↘ error ──(0.75 s)──→ empty
                                     ↘ locked ─(countdown)─→ empty
```

Transitions and the existing behaviour they map to:

| Transition | Trigger | Existing behaviour |
|---|---|---|
| `idle → scanning` | `handleRfidSubmit` (Enter, arrow button, HID reader, dev button) | `GET /api/staff/rfid/:rfid` |
| `scanning → success` | staff record returned | same masked name/initials/role/color as before |
| `scanning → error` | 404 / unregistered / 429 | `Card not registered. See admin.` / `Card not recognized…` |
| `success → step pin` | 1.3 s hold (`TAP_SUCCESS_HOLD_MS`) | previously instant; now the card morphs first |
| `typing → complete` | 4th digit | Sign In arms; **no auto-submit** (the original required a press) |
| `complete → verifying` | Sign In / Enter | `unlockAudio()` then `POST /api/staff/login` |
| `verifying → success` | token returned | `setAuthToken`, hold 900 ms, `onLogin(staff)` |
| `verifying → error` | 401 / `not assigned` | `Incorrect PIN. Try again.` / branch message |
| `verifying → locked` | HTTP 429 | the only lockout that exists (server `express-rate-limit`, 10 tries / 15 min) |
| `pin → tap` | Back, Escape | clears staff, PIN, message and lock state |

`locked` is **not** a new security rule: there is no per-staff attempt counter in
the API, so the countdown is UI feedback for the server's 429 and nothing else.

## Theme

The app's existing mechanism is reused: `data-theme="white"` on `<html>` for the
cream theme, no attribute for espresso (`useTheme`). Nothing about the login
screen changes how themes are chosen.

* All colours come from `--login-*` tokens in `src/styles/login-tokens.css`.
  No component contains a colour literal for a themed surface.
* The NFC card's gradient stops are registered with `@property`, so the metal
  itself interpolates over `--login-theme-fade` (300 ms). Browsers without
  `@property` swap instantly instead of cross-fading — no layout difference.
* Every translucent surface (`--login-surface*`, keys, borders, shadows) is a
  token, so a theme swap is one attribute change.
* Dark mode raised `text-muted`, `text-faint` and `V2.0` to WCAG AA (≥4.5:1);
  `src/styles/global.css` carries the same contrast fix into Admin/POS.

## Shared design language in Admin / POS

Chosen scope: **tokens only**. Admin and POS pick up the new depth, contrast and
theme cross-fade through `--color-*` / `.card-glass` in `global.css`; no JSX or
layout in `AdminDashboard.tsx` / `POSScreen.tsx` was touched.

## Tweakables

Every animated file declares its constants at the top.

| File | Constants |
|---|---|
| `LoginPage.tsx` | `TAP_SUCCESS_HOLD_MS`, `TAP_ERROR_RESET_MS`, `PIN_ERROR_HOLD_MS`, `LOGIN_SUCCESS_HOLD_MS`, `LOCKOUT_SECONDS`, `PIN_IDLE_TIMEOUT_MS`, `RANDOMIZE_KEYPAD` |
| `NfcCard.tsx` | `MAX_TILT_DEG`, `TILT_SPRING`, `FLOAT_DURATION`, `FLOAT_HEIGHT`, `SCAN_NUDGE`, `GLARE_RANGE`, `SHIMMER_ENABLED` |
| `PulseRings.tsx` | `RING_COUNT`, `IDLE_CYCLE`, `SCANNING_CYCLE`, start/end scale + opacity |
| `TapStep.tsx` / `PinStep.tsx` | `CARD_ENTER_SCALE`, `STAGGER`, `STEP_SPRING`, `SHAKE_DURATION` |
| `Keypad.tsx` | `PRESS_SPRING`, `RIPPLE_MS`, `RIPPLE_SCALE`, `RANDOMIZE_BY_DEFAULT` |
| `PinDots.tsx` | `PIN_LENGTH`, `DOT_SPRING`, `RING_BREATHE` |
| `ClockDisplay.tsx` | `ROLL_DURATION`, `ROLL_EASE`, `ROLL_OFFSET` |
| `BrandSidebar.tsx` | `APP_VERSION`, `SIDEBAR_SPRING`, `SIDEBAR_ENTER_OFFSET` |
| `AmbientBackground.tsx` | `DRIFT_DURATIONS`, `DRIFT_DISTANCE`, `WISPS` |

`PIN_IDLE_TIMEOUT_MS` is `0` (disabled) because the app has no login idle timer.
Set it to e.g. `30000` to auto-return to the card step; the PIN step then shows a
small countdown ring next to **Back**.

## Accessibility

* Focus is put on the ID field on arrival at the tap step; **Back** is ≥48 px and
  nudges its arrow on hover/active.
* Keyboard: digits, `Backspace`, `Enter`, `Escape` are handled at window level
  only while the PIN step is mounted.
* A single `aria-live="polite"` region announces card state, `n − of 4 digits`
  and lockout — never the digits themselves.
* `prefers-reduced-motion` comes from `motion`'s `useReducedMotion` plus a CSS
  media query: no float, rings, wisps, shimmer or shakes; steps fade instead.
* `aria-hidden` on the card, rings and dots; the visible copy carries the meaning.
* Focus-visible outlines use the accent token in both themes.

## Performance

* `LazyMotion` + `domMax` (layout animations are required for the card→identity
  morph), `m` components only, so the bundle stays close to the existing one.
* Pointer tilt runs on `useMotionValue` + `useSpring` + `useTransform`: no React
  re-render while the mouse moves.
* Only `transform` / `opacity` are animated. Blur radii are static; the error
  shake, keypad press and ripple are transform-based.
* Continuous loops (float, rings, blobs, wisps, shimmer) pause when
  `document.hidden` or when the step leaves idle/scanning.
* Animation budget: 1 card + 3 rings + 3 blobs + 6 wisps + status dot ≈ 15
  animated elements, all transform/opacity.

## Dependencies

Only `motion` (already a dependency) is used, via `motion/react`:
`LazyMotion`, `domMax`, `m`, `AnimatePresence`, `useMotionValue`, `useSpring`,
`useTransform`, `useReducedMotion`.

No Three.js, WebGL, canvas or new package. `@property` and `mask-composite` are
progressive enhancements.

## Verifying locally

```bash
npm run dev        # http://localhost:3000 — sign in with RFID_EXAMPLE_1 / PIN 0000
npm run type-check
npm run build
```

In dev the tap step shows **Simulate scan**; it is compiled out of production
(`import.meta.env.DEV`).
